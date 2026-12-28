import test from "node:test";
import assert from "node:assert/strict";
import { bootstrapInitialOwner, validateOwnerBootstrapInput } from "../src/auth/owner-bootstrap.js";

const USER_ID = "2f1f0f3a-5c0b-4b9e-9f2d-2f0f3a5c0b4b";

function fakeClient({ existingUsers = [], failRoleInsert = false } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/SELECT id FROM users/.test(sql)) return { rows: existingUsers.map(id => ({ id })), rowCount: existingUsers.length };
      if (/INSERT INTO users/.test(sql)) return { rows: [{ id: USER_ID }], rowCount: 1 };
      if (/INSERT INTO user_roles/.test(sql) && failRoleInsert) throw new Error("role insert failed");
      return { rows: [], rowCount: 0 };
    }
  };
}

test("normalizes and validates owner bootstrap credentials", () => {
  assert.deepEqual(validateOwnerBootstrapInput(" OWNER@Example.COM ", "a-long-owner-password"), {
    email: "owner@example.com",
    password: "a-long-owner-password"
  });
  assert.throws(() => validateOwnerBootstrapInput("invalid", "a-long-owner-password"), /valid email/);
  assert.throws(() => validateOwnerBootstrapInput("owner@example.com", "short"), /12 and 1024/);
});

test("creates the first active owner and grants only the owner role in one transaction", async () => {
  const client = fakeClient();
  const result = await bootstrapInitialOwner({
    client, email: " OWNER@EXAMPLE.COM ", password: "a-long-owner-password"
  });
  assert.deepEqual(result, { userId: USER_ID, email: "owner@example.com" });
  assert.equal(client.calls[0].sql, "BEGIN");
  assert.match(client.calls[1].sql, /pg_advisory_xact_lock/);
  assert.match(client.calls[2].sql, /SELECT id FROM users/);
  assert.match(client.calls[3].sql, /INSERT INTO users/);
  assert.equal(client.calls[3].params[0], "owner@example.com");
  assert.match(client.calls[4].sql, /'owner', NULL/);
  assert.equal(client.calls.at(-1).sql, "COMMIT");
});

test("refuses bootstrap if any user already exists and rolls back", async () => {
  const client = fakeClient({ existingUsers: [USER_ID] });
  await assert.rejects(
    bootstrapInitialOwner({ client, email: "owner@example.com", password: "a-long-owner-password" }),
    error => error.code === "OWNER_ALREADY_EXISTS"
  );
  assert.equal(client.calls.some(call => /INSERT INTO users/.test(call.sql)), false);
  assert.equal(client.calls.at(-1).sql, "ROLLBACK");
});

test("rolls back the user insert if the owner role cannot be granted", async () => {
  const client = fakeClient({ failRoleInsert: true });
  await assert.rejects(
    bootstrapInitialOwner({ client, email: "owner@example.com", password: "a-long-owner-password" }),
    /role insert failed/
  );
  assert.equal(client.calls.at(-1).sql, "ROLLBACK");
});

test("validates credentials before opening a transaction", async () => {
  const client = fakeClient();
  await assert.rejects(
    bootstrapInitialOwner({ client, email: "bad", password: "a-long-owner-password" }),
    /valid email/
  );
  assert.equal(client.calls.length, 0);
});
