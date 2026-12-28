import { verifyPassword } from "./password-credentials.js";

const INVALID_PASSWORD_SENTINEL = "invalid-password-input-sentinel";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 320 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

export function createAuthenticationService({
  pool,
  sessions,
  consumeRateLimit,
  dummyPasswordHash
} = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }
  if (!sessions || typeof sessions.create !== "function") {
    throw new TypeError("A persistent session store is required.");
  }
  if (typeof consumeRateLimit !== "function") {
    throw new TypeError("A rate-limit decision function is required.");
  }
  if (typeof dummyPasswordHash !== "string" || dummyPasswordHash.length < 20) {
    throw new TypeError("A precomputed dummy password hash is required.");
  }

  async function authenticate({ email, password, rateLimitKey } = {}) {
    if (typeof rateLimitKey !== "string" || rateLimitKey.length < 1 || rateLimitKey.length > 256) {
      return null;
    }

    const allowed = await consumeRateLimit(rateLimitKey);
    if (allowed !== true) return null;

    const normalizedEmail = normalizeEmail(email);
    const validPasswordInput = typeof password === "string" &&
      password.length >= 12 && password.length <= 1024;
    const candidatePassword = validPasswordInput ? password : INVALID_PASSWORD_SENTINEL;

    if (!normalizedEmail) {
      await verifyPassword(candidatePassword, dummyPasswordHash);
      return null;
    }

    const result = await pool.query(
      `SELECT id, password_hash, status, credential_version
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    const user = result.rows?.[0] ?? null;
    const hashToCheck = user?.password_hash ?? dummyPasswordHash;
    const passwordMatches = await verifyPassword(candidatePassword, hashToCheck);

    if (!user || user.status !== "active" || !validPasswordInput || !passwordMatches) {
      return null;
    }

    return sessions.create({
      userId: user.id,
      credentialVersion: user.credential_version
    });
  }

  return Object.freeze({ authenticate });
}
