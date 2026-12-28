import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createPersistentSessionStore } from "../src/auth/persistent-session-store.js";

const userId = "00000000-0000-4000-8000-000000000001";
const digest = (token) => createHash("sha256").update(token).digest("hex");

test("creates a random opaque token but persists only its SHA-256 digest", async () => {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql, params });
    return { rowCount: 1, rows: [{ id: "session-id" }] };
  }};
  const store = createPersistentSessionStore({ pool, secureCookies: true, now: () => new Date("2026-01-01T00:00:00Z") });
  const result = await store.create({ userId, credentialVersion: 3 });

  assert.match(result.token, /^[a-f0-9]{64}$/);
  assert.match(result.cookie, /HttpOnly/);
  assert.match(result.cookie, /Secure/);
  assert.match(result.cookie, /SameSite=Strict/);
  assert.match(calls[0].sql, /INSERT INTO user_sessions/);
  assert.equal(calls[0].params[1], digest(result.token));
  assert.equal(calls[0].params.includes(result.token), false);
  assert.equal(calls[0].params[0], userId);
  assert.equal(calls[0].params[2], 3);
});

test("does not issue a session when the user is inactive or credential version is stale", async () => {
  const pool = { async query() { return { rowCount: 0, rows: [] }; } };
  const store = createPersistentSessionStore({ pool });
  await assert.rejects(store.create({ userId }), /Active user/);
});

test("does not issue a session when the database omits rowCount and returns no row", async () => {
  const pool = { async query() { return { rows: [] }; } };
  const store = createPersistentSessionStore({ pool });
  await assert.rejects(store.create({ userId }), /Active user/);
});

test("authentication touches idle expiry and returns only the database actor", async () => {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql, params });
    return { rows: [{ user_id: userId, credential_version: 2 }], rowCount: 1 };
  }};
  const store = createPersistentSessionStore({ pool, now: () => new Date("2026-01-01T00:00:00Z") });
  const token = "a".repeat(64);
  const actor = await store.authenticate("other=x; venture_session=" + token);

  assert.deepEqual(actor, { userId, credentialVersion: 2 });
  assert.equal(calls[0].params[0], digest(token));
  assert.equal(calls[0].params.includes(token), false);
  assert.match(calls[0].sql, /credential_version = u\.credential_version/);
  assert.match(calls[0].sql, /revoked_at IS NULL/);
  assert.match(calls[0].sql, /idle_expires_at >/);
  assert.match(calls[0].sql, /absolute_expires_at >/);
  assert.match(calls[0].sql, /LEAST\(/);
});

test("malformed or missing cookies never reach the database", async () => {
  let calls = 0;
  const store = createPersistentSessionStore({ pool: { async query() { calls += 1; return { rows: [] }; } } });
  assert.equal(await store.authenticate("venture_session=not-a-token"), null);
  assert.equal(await store.authenticate("other=abc"), null);
  assert.equal(calls, 0);
});

test("revoke and revokeAll invalidate one or all active sessions", async () => {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql, params });
    return { rowCount: 2, rows: [] };
  }};
  const store = createPersistentSessionStore({ pool });
  const token = "b".repeat(64);
  assert.equal(await store.revoke("venture_session=" + token), true);
  assert.equal(calls[0].params[0], digest(token));
  assert.equal(calls[0].params.includes(token), false);
  assert.match(calls[0].sql, /revoked_at IS NULL/);
  assert.equal(await store.revokeAll(userId), 2);
  assert.equal(calls[1].params[0], userId);
});

test("session store validates its PostgreSQL pool, user ids and TTL configuration", async () => {
  assert.throws(() => createPersistentSessionStore(), /pool/);
  assert.throws(() => createPersistentSessionStore({ pool: { query() {} }, idleTtlMs: 500 }), /idleTtlMs/);
  assert.throws(() => createPersistentSessionStore({ pool: { query() {} }, idleTtlMs: 60_000, absoluteTtlMs: 30_000 }), /cannot exceed/);
  const store = createPersistentSessionStore({ pool: { async query() { return { rowCount: 1, rows: [{ id: "x" }] }; } } });
  await assert.rejects(store.create({ userId: "invalid" }), /userId/);
  await assert.rejects(store.create({ userId, credentialVersion: 0 }), /credentialVersion/);
});

test("session creation rejects an invalid injected clock", async () => {
  const store = createPersistentSessionStore({ pool: { async query() { return { rowCount: 1, rows: [{ id: "x" }] }; } }, now: () => "not-a-date" });
  await assert.rejects(store.create({ userId }), /valid Date/);
});
