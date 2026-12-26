import test from "node:test";
import assert from "node:assert/strict";
import { verifyDatabaseConnection } from "../src/db/connection-check.js";

test("database connectivity check performs only a SELECT 1 probe", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return { rows: [{ venture_os_connection_check: 1 }] };
    }
  };

  assert.deepEqual(await verifyDatabaseConnection(pool), { reachable: true });
  assert.deepEqual(calls, ["SELECT 1 AS venture_os_connection_check"]);
});

test("database connectivity check rejects unexpected probe results", async () => {
  const pool = { async query() { return { rows: [{ venture_os_connection_check: 0 }] }; } };
  await assert.rejects(verifyDatabaseConnection(pool), /unexpected result/);
});

test("database connectivity check requires a PostgreSQL-compatible pool", async () => {
  await assert.rejects(verifyDatabaseConnection(null), /pool is required/);
});

test("database connectivity errors are propagated to the caller for safe handling", async () => {
  const pool = { async query() { throw new Error("private connection detail"); } };
  await assert.rejects(verifyDatabaseConnection(pool), /private connection detail/);
});
