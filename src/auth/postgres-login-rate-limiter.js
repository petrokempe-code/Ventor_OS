import { createHash } from "node:crypto";

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;

function hashKey(key) {
  if (typeof key !== "string" || key.length < 1 || key.length > 256) return null;
  return createHash("sha256").update(key, "utf8").digest("hex");
}

function readNow(now) {
  const value = now();
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new TypeError("now must return a valid Date.");
  }
  return value;
}

export function createPostgresLoginRateLimiter({
  pool,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  windowMs = DEFAULT_WINDOW_MS,
  now = () => new Date()
} = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 1000) {
    throw new RangeError("maxAttempts must be between 1 and 1000.");
  }
  if (!Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > MAX_WINDOW_MS) {
    throw new RangeError("windowMs must be between 1000 ms and 24 hours.");
  }

  async function check(key) {
    const bucketHash = hashKey(key);
    if (!bucketHash) {
      return Object.freeze({ allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) });
    }
    const currentTime = readNow(now);
    const result = await pool.query(
      "SELECT failure_count, window_started_at FROM identity_login_rate_limits WHERE bucket_hash = $1 LIMIT 1",
      [bucketHash]
    );
    const row = result.rows?.[0];
    if (!row) return Object.freeze({ allowed: true, retryAfterSeconds: 0 });

    const windowStartedAt = new Date(row.window_started_at);
    if (!Number.isFinite(windowStartedAt.getTime())) {
      return Object.freeze({ allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) });
    }
    const elapsed = currentTime.getTime() - windowStartedAt.getTime();
    if (elapsed < 0) {
      return Object.freeze({ allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) });
    }
    if (elapsed >= windowMs || Number(row.failure_count) < maxAttempts) {
      return Object.freeze({ allowed: true, retryAfterSeconds: 0 });
    }
    return Object.freeze({
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((windowMs - elapsed) / 1000))
    });
  }

  async function recordFailure(key) {
    const bucketHash = hashKey(key);
    if (!bucketHash) return false;
    const currentTime = readNow(now);
    await pool.query(
      "INSERT INTO identity_login_rate_limits (bucket_hash, window_started_at, failure_count, updated_at) " +
      "VALUES ($1, $2, 1, $2) " +
      "ON CONFLICT (bucket_hash) DO UPDATE SET " +
      "window_started_at = CASE WHEN identity_login_rate_limits.window_started_at <= $2 - ($3 * interval '1 millisecond') " +
      "THEN $2 ELSE identity_login_rate_limits.window_started_at END, " +
      "failure_count = CASE WHEN identity_login_rate_limits.window_started_at <= $2 - ($3 * interval '1 millisecond') " +
      "THEN 1 ELSE identity_login_rate_limits.failure_count + 1 END, updated_at = $2",
      [bucketHash, currentTime, windowMs]
    );
    await pool.query(
      "DELETE FROM identity_login_rate_limits WHERE updated_at < ($1::timestamptz - interval '24 hours')",
      [currentTime]
    );
    return true;
  }

  async function reset(key) {
    const bucketHash = hashKey(key);
    if (!bucketHash) return false;
    await pool.query("DELETE FROM identity_login_rate_limits WHERE bucket_hash = $1", [bucketHash]);
    return true;
  }

  return Object.freeze({ check, recordFailure, reset });
}
