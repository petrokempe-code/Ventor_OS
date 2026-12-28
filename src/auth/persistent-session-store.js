import { createHash, randomBytes } from "node:crypto";

const COOKIE_NAME = "venture_session";
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const DEFAULT_IDLE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_ABSOLUTE_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function digest(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function readCookie(cookieHeader) {
  if (typeof cookieHeader !== "string") return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== COOKIE_NAME) continue;
    const value = part.slice(separator + 1).trim();
    return TOKEN_PATTERN.test(value) ? value : null;
  }
  return null;
}

function validateTtl(name, value) {
  if (!Number.isSafeInteger(value) || value < 1000 || value > MAX_TTL_MS) {
    throw new RangeError(name + " must be between 1000 ms and 30 days.");
  }
}

export function createPersistentSessionStore({
  pool,
  idleTtlMs = DEFAULT_IDLE_TTL_MS,
  absoluteTtlMs = DEFAULT_ABSOLUTE_TTL_MS,
  secureCookies = false,
  now = () => new Date()
} = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }
  validateTtl("idleTtlMs", idleTtlMs);
  validateTtl("absoluteTtlMs", absoluteTtlMs);
  if (idleTtlMs > absoluteTtlMs) {
    throw new RangeError("idleTtlMs cannot exceed absoluteTtlMs.");
  }

  async function create({ userId, credentialVersion = 1 } = {}) {
    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      throw new TypeError("A valid userId is required.");
    }
    if (!Number.isSafeInteger(credentialVersion) || credentialVersion < 1) {
      throw new TypeError("credentialVersion must be a positive integer.");
    }

    const token = randomBytes(32).toString("hex");
    const createdAt = now();
    if (!(createdAt instanceof Date) || !Number.isFinite(createdAt.getTime())) {
      throw new TypeError("now must return a valid Date.");
    }
    const idleExpiresAt = new Date(createdAt.getTime() + idleTtlMs);
    const absoluteExpiresAt = new Date(createdAt.getTime() + absoluteTtlMs);
    const result = await pool.query(
      `INSERT INTO user_sessions
        (user_id, token_hash, credential_version, created_at, last_seen_at, idle_expires_at, absolute_expires_at)
       SELECT id, $2, $3, $4, $4, $5, $6
       FROM users
       WHERE id = $1 AND status = 'active' AND credential_version = $3
       RETURNING id`,
      [userId, digest(token), credentialVersion, createdAt, idleExpiresAt, absoluteExpiresAt]
    );
    const inserted = result.rowCount ?? result.rows?.length ?? 0;
    if (inserted !== 1) {
      throw new Error("Active user with matching credential version was not found.");
    }
    return Object.freeze({ token, cookie: serializeCookie(token, absoluteTtlMs) });
  }

  async function authenticate(cookieHeader) {
    const token = readCookie(cookieHeader);
    if (!token) return null;
    const currentTime = now();
    if (!(currentTime instanceof Date) || !Number.isFinite(currentTime.getTime())) {
      throw new TypeError("now must return a valid Date.");
    }
    const result = await pool.query(
      `UPDATE user_sessions AS s
       SET last_seen_at = $2,
           idle_expires_at = LEAST($2 + ($3 * interval '1 millisecond'), s.absolute_expires_at)
       FROM users AS u
       WHERE s.token_hash = $1
         AND s.user_id = u.id
         AND s.credential_version = u.credential_version
         AND u.status = 'active'
         AND s.revoked_at IS NULL
         AND s.idle_expires_at > $2
         AND s.absolute_expires_at > $2
       RETURNING s.user_id, s.credential_version`,
      [digest(token), currentTime, idleTtlMs]
    );
    const row = result.rows?.[0];
    return row ? Object.freeze({ userId: row.user_id, credentialVersion: row.credential_version }) : null;
  }

  async function revoke(cookieHeader) {
    const token = readCookie(cookieHeader);
    if (!token) return false;
    const result = await pool.query(
      "UPDATE user_sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL",
      [digest(token), now()]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async function revokeAll(userId) {
    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      throw new TypeError("A valid userId is required.");
    }
    const result = await pool.query(
      "UPDATE user_sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL",
      [userId, now()]
    );
    return result.rowCount ?? 0;
  }

  function serializeCookie(token, maxAgeMs = absoluteTtlMs) {
    if (!TOKEN_PATTERN.test(token)) throw new TypeError("Invalid session token.");
    const secure = secureCookies ? "; Secure" : "";
    return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure}`;
  }

  function clearCookie() {
    const secure = secureCookies ? "; Secure" : "";
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
  }

  return Object.freeze({ cookieName: COOKIE_NAME, create, authenticate, revoke, revokeAll, serializeCookie, clearCookie });
}
