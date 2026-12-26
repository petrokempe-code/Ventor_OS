import test from "node:test";
import assert from "node:assert/strict";
import { createSessionManager } from "../src/auth/session-manager.js";

test("session manager issues an opaque session for valid credentials", () => {
  const sessions = createSessionManager({
    username: "owner",
    password: "a-long-test-password",
    secureCookies: true
  });
  const token = sessions.authenticate("owner", "a-long-test-password");
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(sessions.isAuthenticated(sessions.cookieName + "=" + token), true);
  assert.match(sessions.serializeCookie(token), /HttpOnly/);
  assert.match(sessions.serializeCookie(token), /Secure/);
  assert.match(sessions.serializeCookie(token), /SameSite=Strict/);
});

test("session manager rejects invalid credentials without creating a session", () => {
  const sessions = createSessionManager({ username: "owner", password: "a-long-test-password" });
  assert.equal(sessions.authenticate("owner", "wrong-password"), null);
  assert.equal(sessions.authenticate("other", "a-long-test-password"), null);
  assert.equal(sessions.isAuthenticated(""), false);
});

test("session expires and can be revoked", () => {
  let now = 1000;
  const sessions = createSessionManager({
    username: "owner",
    password: "a-long-test-password",
    ttlMs: 500,
    now: () => now
  });
  const token = sessions.authenticate("owner", "a-long-test-password");
  const cookie = sessions.cookieName + "=" + token;
  assert.equal(sessions.isAuthenticated(cookie), true);
  now = 1501;
  assert.equal(sessions.isAuthenticated(cookie), false);

  now = 2000;
  const second = sessions.authenticate("owner", "a-long-test-password");
  const secondCookie = sessions.cookieName + "=" + second;
  sessions.revoke(secondCookie);
  assert.equal(sessions.isAuthenticated(secondCookie), false);
});

test("session manager validates mandatory credentials and bounds session lifetime", () => {
  assert.throws(() => createSessionManager({ username: "", password: "secret" }), /credentials/);
  assert.throws(() => createSessionManager({ username: "owner", password: "" }), /credentials/);
  assert.throws(() => createSessionManager({ username: "owner", password: "a-long-test-password", ttlMs: 0 }), /ttlMs/);
});
