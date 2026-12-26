import test from "node:test";
import assert from "node:assert/strict";
import { verifyDatabase } from "../src/db/verify.js";

test("database verification executes a read-only identity query and returns server metadata", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return {
        rows: [{
          database: "venture",
          role: "venture_app",
          schema: "public",
          server_version: "17.2"
        }]
      };
    }
  };

  const result = await verifyDatabase(pool);

  assert.deepEqual(result, {
    database: "venture",
    role: "venture_app",
    schema: "public",
    serverVersion: "17.2"
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /current_database\(\)/i);
  assert.match(calls[0], /current_user/i);
  assert.match(calls[0], /current_schema\(\)/i);
  assert.match(calls[0], /server_version/i);
  assert.doesNotMatch(calls[0], /INSERT|UPDATE|DELETE|CREATE|ALTER|DROP/i);
});

test("database verification rejects an absent pool before issuing a query", async () => {
  await assert.rejects(verifyDatabase(null), {
    name: "TypeError",
    message: "A PostgreSQL-compatible pool is required."
  });
});

test("database verification returns a sanitized error without leaking driver details", async () => {
  const pool = {
    async query() {
      throw new Error("private.neon.tech password=super-secret");
    }
  };

  await assert.rejects(verifyDatabase(pool), {
    name: "Error",
    message: "Database verification failed."
  });
});
