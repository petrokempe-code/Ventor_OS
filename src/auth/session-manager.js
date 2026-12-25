import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "venture_session";
const MAX_TTL_MS = 8 * 60 * 60 * 1000;

function safeEqual(left, right) {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  const length = Math.max(a.length, b.length, 1);
  const paddedA = Buffer.alloc(length);
  const paddedB = Buffer.alloc(length);
  a.copy(paddedA);
  b.copy(paddedB);
  return timingSafeEqual(paddedA, paddedB) && a.length === b.length;
}

function readCookie(cookieHeader, name) {
  if (typeof cookieHeader !== "string") return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionManager({
  username,
  password,
  ttlMs = 30 * 60 * 1000,
  secureCookies = false,
  now = () => Date.now()
}) {
  if (typeof username !== "string" || username.trim() === "" ||
      typeof password !== "string" || password.length < 12) {
    throw new TypeError("Dashboard credentials are required; password must contain at least 12 characters.");
  }
  if (!Number.isInteger(ttlMs) || ttlMs < 1 || ttlMs > MAX_TTL_MS) {
    throw new RangeError("ttlMs must be between 1 ms and 8 hours.");
  }

  const sessions = new Map();

  function cleanupExpired() {
    const currentTime = now();
    for (const [key, expiresAt] of sessions) {
      if (expiresAt <= currentTime) sessions.delete(key);
    }
  }

  function authenticate(candidateUsername, candidatePassword) {
    if (typeof candidateUsername !== "string" || typeof candidatePassword !== "string" ||
        candidateUsername.length > 256 || candidatePassword.length > 1024) {
      return null;
    }
    const usernameMatches = safeEqual(candidateUsername, username);
    const passwordMatches = safeEqual(candidatePassword, password);
    if (!usernameMatches || !passwordMatches) return null;

    cleanupExpired();
    const token = randomBytes(32).toString("hex");
    sessions.set(digest(token), now() + ttlMs);
    return token;
  }

  function isAuthenticated(cookieHeader) {
    cleanupExpired();
    const token = readCookie(cookieHeader, COOKIE_NAME);
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return false;
    return sessions.has(digest(token));
  }

  function revoke(cookieHeader) {
    const token = readCookie(cookieHeader, COOKIE_NAME);
    if (typeof token === "string" && /^[a-f0-9]{64}$/.test(token)) {
      sessions.delete(digest(token));
    }
  }

  function serializeCookie(token) {
    const secure = secureCookies ? "; Secure" : "";
    return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(ttlMs / 1000)}${secure}`;
  }

  function clearCookie() {
    const secure = secureCookies ? "; Secure" : "";
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
  }

  function getAuthenticatedActor(cookieHeader) {
    return isAuthenticated(cookieHeader) ? username : null;
  }

  return Object.freeze({
    cookieName: COOKIE_NAME,
    authenticate,
    isAuthenticated,
    getAuthenticatedActor,
    revoke,
    serializeCookie,
    clearCookie
  });
}
