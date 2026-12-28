import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword } from "../src/auth/password-credentials.js";
import { createAuthenticationService } from "../src/auth/authentication-service.js";

const PASSWORD = "correct horse battery staple";
const USER = {
  id: "2f1f0f3a-5c0b-4b9e-9f2d-2f0f3a5c0b4b",
  password_hash: null,
  status: "active",
  credential_version: 3
};

async function fixture({ user = USER, allowed = true } = {}) {
  const realHash = await hashPassword(PASSWORD);
  const dummyHash = await hashPassword("dummy password for timing");
  const calls = { queries: [], rateLimit: [], sessions: [] };
  const pool = {
    async query(sql, params) {
      calls.queries.push({ sql, params });
      return { rows: user ? [{ ...user, password_hash: user.password_hash ?? realHash }] : [] };
    }
  };
  const sessions = {
    async create(input) {
      calls.sessions.push(input);
      return { token: "issued-session" };
    }
  };
  const service = createAuthenticationService({
    pool,
    sessions,
    dummyPasswordHash: dummyHash,
    consumeRateLimit: async key => {
      calls.rateLimit.push(key);
      return allowed;
    }
  });
  return { service, calls, realHash };
}

test("authenticates active users and creates a version-bound persistent session", async () => {
  const { service, calls } = await fixture();
  const result = await service.authenticate({
    email: " OWNER@EXAMPLE.COM ",
    password: PASSWORD,
    rateLimitKey: "opaque-client-bucket"
  });

  assert.deepEqual(result, { token: "issued-session" });
  assert.deepEqual(calls.queries[0].params, ["owner@example.com"]);
  assert.deepEqual(calls.sessions, [{
    userId: USER.id,
    credentialVersion: USER.credential_version
  }]);
  assert.deepEqual(calls.rateLimit, ["opaque-client-bucket"]);
});

test("returns the same null result for unknown users and wrong passwords", async () => {
  const missing = await fixture({ user: null });
  const wrong = await fixture();
  assert.equal(await missing.service.authenticate({
    email: "nobody@example.com", password: PASSWORD, rateLimitKey: "client"
  }), null);
  assert.equal(await wrong.service.authenticate({
    email: "owner@example.com", password: "wrong password entirely", rateLimitKey: "client"
  }), null);
  assert.equal(missing.calls.sessions.length, 0);
  assert.equal(wrong.calls.sessions.length, 0);
});

test("disabled users cannot create sessions even with a correct password", async () => {
  const { service, calls } = await fixture({
    user: { ...USER, status: "disabled" }
  });
  assert.equal(await service.authenticate({
    email: "owner@example.com", password: PASSWORD, rateLimitKey: "client"
  }), null);
  assert.equal(calls.sessions.length, 0);
});

test("rate limit rejection prevents database access", async () => {
  const { service, calls } = await fixture({ allowed: false });
  assert.equal(await service.authenticate({
    email: "owner@example.com", password: PASSWORD, rateLimitKey: "client"
  }), null);
  assert.equal(calls.queries.length, 0);
  assert.equal(calls.sessions.length, 0);
});

test("invalid email and malformed password fail closed without session creation", async () => {
  const { service, calls } = await fixture();
  assert.equal(await service.authenticate({
    email: "not-an-email", password: PASSWORD, rateLimitKey: "client"
  }), null);
  assert.equal(await service.authenticate({
    email: "owner@example.com", password: "short", rateLimitKey: "client"
  }), null);
  assert.equal(calls.sessions.length, 0);
});

test("rate-limit key is mandatory and bounded", async () => {
  const { service, calls } = await fixture();
  assert.equal(await service.authenticate({
    email: "owner@example.com", password: PASSWORD
  }), null);
  assert.equal(await service.authenticate({
    email: "owner@example.com", password: PASSWORD, rateLimitKey: "x".repeat(257)
  }), null);
  assert.equal(calls.rateLimit.length, 0);
});

test("constructor rejects missing rate limiting and dummy hash configuration", async () => {
  const pool = { query: async () => ({ rows: [] }) };
  const sessions = { create: async () => ({}) };
  assert.throws(() => createAuthenticationService({ pool, sessions }), /rate-limit/);
  assert.throws(() => createAuthenticationService({
    pool, sessions, consumeRateLimit: async () => true
  }), /dummy password hash/);
});
