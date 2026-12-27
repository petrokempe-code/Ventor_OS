import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("../migrations/005_affiliate_audit_immutability.sql", import.meta.url);
const runnerUrl = new URL("../scripts/migrate.mjs", import.meta.url);

test("affiliate conversion audit ledger rejects UPDATE, DELETE, and TRUNCATE", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /CREATE OR REPLACE FUNCTION prevent_affiliate_conversion_event_mutation/i);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON affiliate_conversion_events/i);
  assert.match(sql, /BEFORE TRUNCATE ON affiliate_conversion_events/i);
  assert.match(sql, /RAISE EXCEPTION/i);
});

test("migration runner applies audit immutability after the audit tables exist", async () => {
  const runner = await readFile(runnerUrl, "utf8");
  assert.match(runner, /004_affiliate_import_audit[\s\S]*005_affiliate_audit_immutability/);
});
