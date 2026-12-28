import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createPersistentSessionStore } from "../src/auth/persistent-session-store.js";

const databaseUrl = process.env.TEST_DATABASE_URL;

test("identity draft schema supports real PostgreSQL session create, authenticate, and revoke", {
  skip: !databaseUrl && !process.env.CI
}, async () => {
  assert.ok(databaseUrl, "TEST_DATABASE_URL must point to the disposable CI PostgreSQL service");

  const admin = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `identity_it_${randomBytes(8).toString("hex")}`;
  let scoped;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({
      connectionString: databaseUrl,
      max: 2,
      options: `-c search_path=${schema},public`
    });

    for (const file of ["001_initial_schema.sql", "002_identity_sessions_draft.sql"]) {
      const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8");
      await scoped.query(sql);
    }

    const user = await scoped.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, credential_version",
      ["owner@example.invalid", "scrypt$test-only-placeholder-hash"]
    );
    const userId = user.rows[0].id;
    const store = createPersistentSessionStore({
      pool: scoped,
      secureCookies: true,
      now: () => new Date("2026-12-28T12:00:00.000Z")
    });

    const issued = await store.create({ userId, credentialVersion: user.rows[0].credential_version });
    assert.match(issued.cookie, /HttpOnly/);
    assert.match(issued.cookie, /Secure/);
    assert.match(issued.cookie, /SameSite=Strict/);

    const stored = await scoped.query(
      "SELECT token_hash FROM user_sessions WHERE user_id = $1",
      [userId]
    );
    assert.equal(stored.rows.length, 1);
    assert.notEqual(stored.rows[0].token_hash, issued.token);
    assert.equal(stored.rows[0].token_hash.length, 64);

    const actor = await store.authenticate(issued.cookie.split(";")[0]);
    assert.deepEqual(actor, { userId, credentialVersion: user.rows[0].credential_version });

    assert.equal(await store.revoke(issued.cookie), true);
    assert.equal(await store.authenticate(issued.cookie.split(";")[0]), null);
  } finally {
    if (scoped) await scoped.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
