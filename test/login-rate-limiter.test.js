import test from "node:test";
import assert from "node:assert/strict";
import { createLoginRateLimiter } from "../src/auth/login-rate-limiter.js";

test("login limiter allows attempts below the configured threshold", () => {
  const limiter = createLoginRateLimiter({ maxAttempts: 2, windowMs: 1000 });
  assert.deepEqual(limiter.check("127.0.0.1"), { allowed: true, retryAfterSeconds: 0 });
  limiter.recordFailure("127.0.0.1");
  assert.equal(limiter.check("127.0.0.1").allowed, true);
});

test("login limiter blocks after the threshold and reports remaining window", () => {
  let now = 1000;
  const limiter = createLoginRateLimiter({ maxAttempts: 2, windowMs: 5000, now: () => now });
  limiter.recordFailure("client-a");
  limiter.recordFailure("client-a");
  assert.deepEqual(limiter.check("client-a"), { allowed: false, retryAfterSeconds: 5 });
  now = 6001;
  assert.deepEqual(limiter.check("client-a"), { allowed: true, retryAfterSeconds: 0 });
});

test("successful authentication can reset failures for one client only", () => {
  const limiter = createLoginRateLimiter({ maxAttempts: 1 });
  limiter.recordFailure("client-a");
  limiter.recordFailure("client-b");
  limiter.reset("client-a");
  assert.equal(limiter.check("client-a").allowed, true);
  assert.equal(limiter.check("client-b").allowed, false);
});

test("login limiter validates bounds and ignores invalid keys", () => {
  assert.throws(() => createLoginRateLimiter({ maxAttempts: 0 }), /maxAttempts/);
  assert.throws(() => createLoginRateLimiter({ windowMs: 0 }), /windowMs/);
  const limiter = createLoginRateLimiter();
  limiter.recordFailure("");
  assert.equal(limiter.check("").allowed, false);
});
