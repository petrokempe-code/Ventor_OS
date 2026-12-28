import test from "node:test";
import assert from "node:assert/strict";
import { createAuthorizationPolicy } from "../src/auth/authorization-policy.js";

test("denies every permission when no explicit role policy is configured", () => {
  const policy = createAuthorizationPolicy();
  assert.equal(policy.authorize({ roles: ["owner"], permission: "dashboard:read" }), false);
  assert.equal(policy.authorize({ roles: ["operator"], permission: "offers:write" }), false);
});

test("grants only permissions explicitly assigned to one of the actor roles", () => {
  const policy = createAuthorizationPolicy({
    rolePermissions: {
      owner: ["dashboard:read", "users:manage"],
      operator: ["dashboard:read"],
      viewer: []
    }
  });

  assert.equal(policy.authorize({ roles: ["operator"], permission: "dashboard:read" }), true);
  assert.equal(policy.authorize({ roles: ["viewer"], permission: "dashboard:read" }), false);
  assert.equal(policy.authorize({ roles: ["operator"], permission: "users:manage" }), false);
  assert.equal(policy.authorize({ roles: ["viewer", "owner"], permission: "users:manage" }), true);
});

test("unknown roles and malformed authorization requests fail closed", () => {
  const policy = createAuthorizationPolicy({ rolePermissions: { owner: ["dashboard:read"] } });
  assert.equal(policy.authorize({ roles: ["superuser"], permission: "dashboard:read" }), false);
  assert.equal(policy.authorize({ roles: [], permission: "dashboard:read" }), false);
  assert.equal(policy.authorize({ roles: ["owner"], permission: "" }), false);
  assert.equal(policy.authorize({ roles: "owner", permission: "dashboard:read" }), false);
  assert.equal(policy.authorize(null), false);
});

test("rejects malformed policy definitions instead of silently broadening access", () => {
  assert.throws(() => createAuthorizationPolicy({ rolePermissions: [] }), /plain object/);
  assert.throws(() => createAuthorizationPolicy({ rolePermissions: { owner: "all" } }), /array/);
  assert.throws(() => createAuthorizationPolicy({ rolePermissions: { owner: [""] } }), /non-empty/);
  assert.throws(() => createAuthorizationPolicy({ rolePermissions: { owner: [1] } }), /non-empty/);
});

test("does not inherit permissions from object prototypes", () => {
  const inherited = Object.create({ owner: ["users:manage"] });
  const policy = createAuthorizationPolicy({ rolePermissions: inherited });
  assert.equal(policy.authorize({ roles: ["owner"], permission: "users:manage" }), false);
});
