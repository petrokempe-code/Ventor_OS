import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardServer } from "../src/dashboard/server.js";
import { createSessionManager } from "../src/auth/session-manager.js";
import { createLoginRateLimiter } from "../src/auth/login-rate-limiter.js";

async function withServer(identityAuth, run) {
  const sessions = createSessionManager({ username: "legacy-owner", password: "a-long-test-password" });
  const server = createDashboardServer({ pool: null, sessions, identityAuth });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try { await run(baseUrl); }
  finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

function identityFixture({ issue = true } = {}) {
  const calls = { authenticate: [], session: [], revoke: [], failures: [], resets: [] };
  const limiter = createLoginRateLimiter();
  const identityAuth = {
    loginLimiter: limiter,
    authentication: {
      async authenticate(input) {
        calls.authenticate.push(input);
        return issue ? { token: "opaque-token", cookie: "venture_session=opaque-token; HttpOnly; SameSite=Strict; Max-Age=28800" } : null;
      }
    },
    sessions: {
      async authenticate(cookie) { calls.session.push(cookie); return cookie.includes("venture_session=opaque-token") ? { userId: "user-1" } : null; },
      async revoke(cookie) { calls.revoke.push(cookie); return true; },
      clearCookie() { return "venture_session=; HttpOnly; SameSite=Strict; Max-Age=0"; }
    },
    getRateLimitKey(request) { return "test-client"; }
  };
  return { identityAuth, calls, limiter };
}

test("identity login issues a persistent-session cookie after authentication", async () => {
  const { identityAuth, calls } = identityFixture();
  await withServer(identityAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "correct horse battery staple" })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(calls.authenticate.length, 1);
    assert.equal(calls.authenticate[0].email, "owner@example.com");
    assert.equal(calls.authenticate[0].rateLimitKey, "test-client");
  });
});

test("identity login rejects invalid credentials without setting a cookie", async () => {
  const { identityAuth } = identityFixture({ issue: false });
  await withServer(identityAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "wrong password" })
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(await response.json(), { error: "Invalid email or password." });
  });
});

test("identity login rejects cross-origin and non-JSON requests", async () => {
  const { identityAuth, calls } = identityFixture();
  await withServer(identityAuth, async baseUrl => {
    const crossOrigin = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://attacker.example" },
      body: JSON.stringify({})
    });
    assert.equal(crossOrigin.status, 403);
    const wrongType = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "email=owner"
    });
    assert.equal(wrongType.status, 415);
    assert.equal(calls.authenticate.length, 0);
  });
});

test("identity session and logout use the persistent session store", async () => {
  const { identityAuth, calls } = identityFixture();
  await withServer(identityAuth, async baseUrl => {
    const session = await fetch(`${baseUrl}/api/identity/session`, {
      headers: { cookie: "venture_session=opaque-token" }
    });
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { authenticated: true });
    const logout = await fetch(`${baseUrl}/api/identity/logout`, {
      method: "POST",
      headers: { cookie: "venture_session=opaque-token" }
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
    assert.deepEqual(await logout.json(), { ok: true });
    assert.deepEqual(calls.revoke, ["venture_session=opaque-token"]);
  });
});

test("identity routes fail closed when no identity adapter is configured", async () => {
  await withServer(null, async baseUrl => {
    const login = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(login.status, 503);
    const session = await fetch(`${baseUrl}/api/identity/session`);
    assert.equal(session.status, 503);
  });
});

test("identity logout rejects cross-origin requests", async () => {
  const { identityAuth, calls } = identityFixture();
  await withServer(identityAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/identity/logout`, {
      method: "POST",
      headers: { origin: "https://attacker.example" }
    });
    assert.equal(response.status, 403);
    assert.equal(calls.revoke.length, 0);
  });
});

test("identity login fails closed when no explicit rate limiter is configured", async () => {
  const { identityAuth, calls } = identityFixture();
  delete identityAuth.loginLimiter;
  await withServer(identityAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "correct horse battery staple" })
    });
    assert.equal(response.status, 503);
    assert.equal(calls.authenticate.length, 0);
  });
});

test("identity login fails closed when the persistent rate limiter is unavailable", async () => {
  const { identityAuth, calls } = identityFixture();
  identityAuth.loginLimiter = {
    async check() { throw new Error("database unavailable"); },
    async recordFailure() {},
    async reset() {}
  };
  await withServer(identityAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/identity/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "correct horse battery staple" })
    });
    assert.equal(response.status, 503);
    assert.equal(calls.authenticate.length, 0);
  });
});
