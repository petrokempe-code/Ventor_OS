import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createPostgresLoginRateLimiter } from "../src/auth/postgres-login-rate-limiter.js";

const databaseUrl = process.env.TEST_DATABASE_URL;

test("PostgreSQL login limiter stores only hashed keys and enforces a shared failure window", {
  skip: !databaseUrl && !process.env.CI
}, async () => {
  assert.ok(databaseUrl, "TEST_DATABASE_URL must point to the disposable CI PostgreSQL service");
  const admin = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = "login_limit_it_" + randomBytes(8).toString("hex");
  let scoped;
  try {
    await admin.query('CREATE SCHEMA "' + schema + '"');
    scoped = new Pool({
      connectionString: databaseUrl,
      max: 2,
      options: "-c search_path=" + schema + ",public"
    });
    const sql = await readFile(new URL("../migrations/007_identity_login_rate_limits.sql", import.meta.url), "utf8");
    await scoped.query(sql);

    let now = new Date("2026-12-29T10:00:00.000Z");
    const limiter = createPostgresLoginRateLimiter({
      pool: scoped,
      maxAttempts: 2,
      windowMs: 5000,
      now: () => now
    });
    const key = "198.51.100.10";
    assert.deepEqual(await limiter.check(key), { allowed: true, retryAfterSeconds: 0 });
    await limiter.recordFailure(key);
    assert.deepEqual(await limiter.check(key), { allowed: true, retryAfterSeconds: 0 });
    await limiter.recordFailure(key);
    assert.deepEqual(await limiter.check(key), { allowed: false, retryAfterSeconds: 5 });

    const stored = await scoped.query("SELECT bucket_hash FROM identity_login_rate_limits");
    assert.equal(stored.rows.length, 1);
    assert.notEqual(stored.rows[0].bucket_hash, key);
    assert.match(stored.rows[0].bucket_hash, /^[a-f0-9]{64}$/);

    now = new Date("2026-12-29T10:00:05.001Z");
    assert.deepEqual(await limiter.check(key), { allowed: true, retryAfterSeconds: 0 });
    assert.equal(await limiter.reset(key), true);
    assert.deepEqual(await limiter.check(key), { allowed: true, retryAfterSeconds: 0 });
  } finally {
    if (scoped) await scoped.end();
    await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await admin.end();
  }
});

test("PostgreSQL login limiter rejects invalid keys and configuration", () => {
  const pool = { query: async () => ({ rows: [] }) };
  assert.throws(() => createPostgresLoginRateLimiter(), /pool/);
  assert.throws(() => createPostgresLoginRateLimiter({ pool, maxAttempts: 0 }), /maxAttempts/);
  assert.throws(() => createPostgresLoginRateLimiter({ pool, windowMs: 0 }), /windowMs/);
});

test("PostgreSQL login limiter fails closed on invalid or future window timestamps", async () => {
  const pool = {
    async query() {
      return { rows: [{ failure_count: 2, window_started_at: "invalid-date" }] };
    }
  };
  const limiter = createPostgresLoginRateLimiter({
    pool,
    maxAttempts: 2,
    windowMs: 5000,
    now: () => new Date("2026-12-29T10:00:00.000Z")
  });
  assert.deepEqual(await limiter.check("client"), { allowed: false, retryAfterSeconds: 5 });

  pool.query = async () => ({
    rows: [{ failure_count: 2, window_started_at: "2026-12-29T10:00:01.000Z" }]
  });
  assert.deepEqual(await limiter.check("client"), { allowed: false, retryAfterSeconds: 5 });
});
