import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("../migrations/004_affiliate_import_audit.sql", import.meta.url);
const runnerUrl = new URL("../scripts/migrate.mjs", import.meta.url);

test("affiliate import audit migration defines batch and append-only conversion event tables", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS affiliate_import_batches/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS affiliate_conversion_events/i);
  assert.match(sql, /source_checksum char\(64\)/i);
  assert.match(sql, /previous_status text/i);
  assert.match(sql, /new_status text NOT NULL/i);
  assert.match(sql, /FOREIGN KEY \(batch_id\) REFERENCES affiliate_import_batches/i);
  assert.match(sql, /UNIQUE \(batch_id, row_number\)/i);
});

test("affiliate import audit schema excludes direct customer identifiers", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.doesNotMatch(sql, /\b(email|phone|full_name|ip_address|postal_address|bank_account)\b/i);
});

test("migration runner applies affiliate import audit only after the revenue schema", async () => {
  const runner = await readFile(runnerUrl, "utf8");
  assert.match(runner, /003_affiliate_revenue[\s\S]*004_affiliate_import_audit/);
});
