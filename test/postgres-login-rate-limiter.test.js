import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresLoginRateLimiter } from "../src/auth/postgres-login-rate-limiter.js";

test("allows a key when PostgreSQL has no active block", async () => {
  const calls = [];
  const limiter = createPostgresLoginRateLimiter({
    pool: { async query(sql, params) { calls.push({ sql, params }); return { rows: [] }; } },
    secret: "test-secret-with-at-least-32-characters",
    now: () => new Date("2026-12-29T10:00:00.000Z")
  });
  assert.deepEqual(await limiter.check("client-a"), { allowed: true, retryAfterSeconds: 0 });
  assert.match(calls[0].sql, /FROM login_rate_limits/);
  assert.notEqual(calls[0].params[0], "client-a");
});

test("reports the remaining block time from the database", async () => {
  const limiter = createPostgresLoginRateLimiter({
    pool: { async query() { return { rows: [{ blocked_until: new Date("2026-12-29T10:00:07.500Z") }] }; } },
    secret: "test-secret-with-at-least-32-characters",
    now: () => new Date("2026-12-29T10:00:00.000Z")
  });
  assert.deepEqual(await limiter.check("client-a"), { allowed: false, retryAfterSeconds: 8 });
});

test("records failures atomically without persisting the raw rate-limit key", async () => {
  const calls = [];
  const limiter = createPostgresLoginRateLimiter({
    pool: { async query(sql, params) { calls.push({ sql, params }); return { rowCount: 1, rows: [] }; } },
    secret: "test-secret-with-at-least-32-characters",
    now: () => new Date("2026-12-29T10:00:00.000Z")
  });
  await limiter.recordFailure("client-a");
  assert.match(calls[0].sql, /ON CONFLICT/);
  assert.match(calls[0].sql, /failures/);
  assert.notEqual(calls[0].params[0], "client-a");
});

test("resets a single key and rejects invalid keys", async () => {
  const calls = [];
  const limiter = createPostgresLoginRateLimiter({
    pool: { async query(sql, params) { calls.push({ sql, params }); return { rowCount: 1, rows: [] }; } },
    secret: "test-secret-with-at-least-32-characters"
  });
  await limiter.reset("client-a");
  assert.match(calls[0].sql, /DELETE FROM login_rate_limits/);
  assert.notEqual(calls[0].params[0], "client-a");
  await assert.rejects(limiter.check(""), /rate-limit key/);
});

test("requires a PostgreSQL pool and a strong HMAC secret", () => {
  assert.throws(() => createPostgresLoginRateLimiter(), /pool/);
  assert.throws(() => createPostgresLoginRateLimiter({
    pool: { query() {} }, secret: "too-short"
  }), /32 characters/);
});
