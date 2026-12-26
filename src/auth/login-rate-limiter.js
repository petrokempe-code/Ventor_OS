export function createLoginRateLimiter({
  maxAttempts = 5,
  windowMs = 15 * 60 * 1000,
  now = () => Date.now(),
  maxKeys = 10_000
} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError("maxAttempts must be a positive integer.");
  }
  if (!Number.isInteger(windowMs) || windowMs < 1) {
    throw new RangeError("windowMs must be a positive integer.");
  }
  if (!Number.isInteger(maxKeys) || maxKeys < 1) {
    throw new RangeError("maxKeys must be a positive integer.");
  }

  const failuresByKey = new Map();

  function activeFailures(key) {
    const cutoff = now() - windowMs;
    const active = (failuresByKey.get(key) ?? []).filter((timestamp) => timestamp > cutoff);
    if (active.length) failuresByKey.set(key, active);
    else failuresByKey.delete(key);
    return active;
  }

  function check(key) {
    if (typeof key !== "string" || key.length === 0 || key.length > 256) {
      return Object.freeze({ allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) });
    }
    const failures = activeFailures(key);
    if (failures.length < maxAttempts) {
      return Object.freeze({ allowed: true, retryAfterSeconds: 0 });
    }
    const retryAfterSeconds = Math.max(1, Math.ceil((failures[0] + windowMs - now()) / 1000));
    return Object.freeze({ allowed: false, retryAfterSeconds });
  }

  function recordFailure(key) {
    if (typeof key !== "string" || key.length === 0 || key.length > 256) return;
    const failures = activeFailures(key);
    if (!failuresByKey.has(key) && failuresByKey.size >= maxKeys) {
      const oldestKey = failuresByKey.keys().next().value;
      if (oldestKey !== undefined) failuresByKey.delete(oldestKey);
    }
    failures.push(now());
    failuresByKey.set(key, failures);
  }

  function reset(key) {
    failuresByKey.delete(key);
  }

  return Object.freeze({ check, recordFailure, reset });
}
