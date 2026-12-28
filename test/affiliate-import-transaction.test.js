import test from "node:test";
import assert from "node:assert/strict";
import { runAffiliateImportTransaction } from "../src/affiliate/import-transaction.js";

function createPool({ failAt = null } = {}) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql === failAt) throw new Error(`failed: ${sql}`);
      return { rows: [] };
    },
    release() {
      calls.push("RELEASE");
    }
  };
  return {
    calls,
    client,
    async connect() {
      calls.push("CONNECT");
      return client;
    }
  };
}

test("affiliate import commits only after the complete batch callback succeeds", async () => {
  const pool = createPool();
  const result = await runAffiliateImportTransaction(pool, async (client) => {
    pool.calls.push("WORK");
    assert.equal(client, pool.client);
    return { inserted: 2 };
  });

  assert.deepEqual(result, { inserted: 2 });
  assert.deepEqual(pool.calls, ["CONNECT", "BEGIN", "WORK", "COMMIT", "RELEASE"]);
});

test("affiliate import rolls back a failed batch and always releases its connection", async () => {
  const pool = createPool();
  const failure = new Error("simulated insert failure");

  await assert.rejects(
    runAffiliateImportTransaction(pool, async () => {
      pool.calls.push("WORK");
      throw failure;
    }),
    (error) => error === failure
  );

  assert.deepEqual(pool.calls, ["CONNECT", "BEGIN", "WORK", "ROLLBACK", "RELEASE"]);
});

test("affiliate import does not run work or rollback when BEGIN fails", async () => {
  const pool = createPool({ failAt: "BEGIN" });

  await assert.rejects(
    runAffiliateImportTransaction(pool, async () => {
      pool.calls.push("WORK");
    }),
    /failed: BEGIN/
  );

  assert.deepEqual(pool.calls, ["CONNECT", "BEGIN", "RELEASE"]);
});

test("affiliate import preserves the batch error when rollback also fails", async () => {
  const pool = createPool({ failAt: "ROLLBACK" });
  const failure = new Error("simulated batch failure");

  await assert.rejects(
    runAffiliateImportTransaction(pool, async () => {
      throw failure;
    }),
    (error) => {
      assert.equal(error, failure);
      assert.match(error.rollbackError?.message ?? "", /failed: ROLLBACK/);
      return true;
    }
  );

  assert.deepEqual(pool.calls, ["CONNECT", "BEGIN", "ROLLBACK", "RELEASE"]);
});

test("affiliate import rejects pools without a connect method", async () => {
  await assert.rejects(
    runAffiliateImportTransaction({}, async () => {}),
    /pool.connect/
  );
});

test("affiliate import rolls back when COMMIT fails", async () => {
  const pool = createPool({ failAt: "COMMIT" });

  await assert.rejects(
    runAffiliateImportTransaction(pool, async () => {
      pool.calls.push("WORK");
      return { inserted: 1 };
    }),
    /failed: COMMIT/
  );

  assert.deepEqual(pool.calls, ["CONNECT", "BEGIN", "WORK", "COMMIT", "ROLLBACK", "RELEASE"]);
});
