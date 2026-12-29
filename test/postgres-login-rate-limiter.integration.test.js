import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createPostgresLoginRateLimiter } from "../src/auth/postgres-login-rate-limiter.js";

const databaseUrl = process.env.TEST_DATABASE_URL;

test("PostgreSQL login limiter shares atomic failures, blocks, expires, and resets", {
  skip: !databaseUrl && !process.env.CI
}, async () => {
  assert.ok(databaseUrl, "TEST_DATABASE_URL must point to the disposable CI PostgreSQL service");
  const admin = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `login_limit_it_${randomBytes(8).toString("hex")}`;
  let scoped;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({
      connectionString: databaseUrl,
      max: 2,
      options: `-c search_path=${schema},public`
    });
    const sql = await readFile(new URL("../migrations/007_login_rate_limits.sql", import.meta.url), "utf8");
    await scoped.query(sql);

    let now = new Date("2026-12-29T10:00:00.000Z");
    const limiter = createPostgresLoginRateLimiter({
      pool: scoped,
      secret: "integration-test-secret-with-at-least-32-characters",
      maxAttempts: 2,
      windowMs: 5000,
      now: () => now
    });

    assert.deepEqual(await limiter.check("client-a"), { allowed: true, retryAfterSeconds: 0 });
    await limiter.recordFailure("client-a");
    assert.deepEqual(await limiter.check("client-a"), { allowed: true, retryAfterSeconds: 0 });
    await limiter.recordFailure("client-a");
    assert.deepEqual(await limiter.check("client-a"), { allowed: false, retryAfterSeconds: 5 });

    const stored = await scoped.query("SELECT key_hash, failures, blocked_until FROM login_rate_limits");
    assert.equal(stored.rows.length, 1);
    assert.equal(stored.rows[0].failures, 2);
    assert.equal(stored.rows[0].key_hash.length, 64);
    assert.notEqual(stored.rows[0].key_hash, "client-a");

    now = new Date("2026-12-29T10:00:05.001Z");
    assert.deepEqual(await limiter.check("client-a"), { allowed: true, retryAfterSeconds: 0 });
    await limiter.reset("client-a");
    assert.equal((await scoped.query("SELECT key_hash FROM login_rate_limits")).rowCount, 0);
  } finally {
    if (scoped) await scoped.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
