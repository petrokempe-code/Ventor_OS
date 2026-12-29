import { createHmac } from "node:crypto";

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

function digestKey(secret, key) {
  return createHmac("sha256", secret).update(key, "utf8").digest("hex");
}

export function createPostgresLoginRateLimiter({
  pool,
  secret,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  windowMs = DEFAULT_WINDOW_MS,
  now = () => new Date()
} = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new TypeError("A login rate-limit HMAC secret of at least 32 characters is required.");
  }
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100) {
    throw new RangeError("maxAttempts must be between 1 and 100.");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > 24 * 60 * 60 * 1000) {
    throw new RangeError("windowMs must be between 1000 ms and 24 hours.");
  }

  function keyHash(key) {
    if (typeof key !== "string" || key.length < 1 || key.length > 256) {
      throw new TypeError("A non-empty rate-limit key of at most 256 characters is required.");
    }
    return digestKey(secret, key);
  }

  function currentTime() {
    const value = now();
    if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
      throw new TypeError("now must return a valid Date.");
    }
    return value;
  }

  async function check(key) {
    const result = await pool.query(
      "SELECT blocked_until FROM login_rate_limits WHERE key_hash = $1 LIMIT 1",
      [keyHash(key)]
    );
    const blockedUntil = result.rows?.[0]?.blocked_until;
    if (blockedUntil == null) return Object.freeze({ allowed: true, retryAfterSeconds: 0 });
    const blockedAt = new Date(blockedUntil).getTime();
    if (!Number.isFinite(blockedAt)) {
      throw new Error("Stored login rate-limit timestamp is invalid.");
    }
    const remainingMs = blockedAt - currentTime().getTime();
    if (remainingMs <= 0) return Object.freeze({ allowed: true, retryAfterSeconds: 0 });
    return Object.freeze({
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000))
    });
  }

  async function recordFailure(key) {
    const timestamp = currentTime();
    await pool.query(
      `INSERT INTO login_rate_limits
         (key_hash, failures, window_started_at, blocked_until, updated_at)
       VALUES (
         $1, 1, $2,
         CASE WHEN $4 <= 1 THEN $2 + ($3 * interval '1 millisecond') ELSE NULL END,
         $2
       )
       ON CONFLICT (key_hash) DO UPDATE SET
         failures = CASE
           WHEN login_rate_limits.window_started_at <= EXCLUDED.updated_at - ($3 * interval '1 millisecond') THEN 1
           ELSE login_rate_limits.failures + 1
         END,
         window_started_at = CASE
           WHEN login_rate_limits.window_started_at <= EXCLUDED.updated_at - ($3 * interval '1 millisecond') THEN EXCLUDED.updated_at
           ELSE login_rate_limits.window_started_at
         END,
         blocked_until = CASE
           WHEN (
             CASE
               WHEN login_rate_limits.window_started_at <= EXCLUDED.updated_at - ($3 * interval '1 millisecond') THEN 1
               ELSE login_rate_limits.failures + 1
             END
           ) >= $4
           THEN CASE
             WHEN login_rate_limits.window_started_at <= EXCLUDED.updated_at - ($3 * interval '1 millisecond')
               THEN EXCLUDED.updated_at + ($3 * interval '1 millisecond')
             ELSE login_rate_limits.window_started_at + ($3 * interval '1 millisecond')
           END
           ELSE NULL
         END,
         updated_at = EXCLUDED.updated_at`,
      [keyHash(key), timestamp, windowMs, maxAttempts]
    );
  }

  async function reset(key) {
    await pool.query("DELETE FROM login_rate_limits WHERE key_hash = $1", [keyHash(key)]);
  }

  return Object.freeze({ check, recordFailure, reset });
}
