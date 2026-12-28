import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("../migrations/003_affiliate_revenue.sql", import.meta.url);
const runnerUrl = new URL("../scripts/migrate.mjs", import.meta.url);

test("affiliate revenue migration defines gated programmes, offers and attribution tables", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  for (const table of [
    "affiliate_programs",
    "affiliate_offers",
    "affiliate_click_events",
    "affiliate_conversions"
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`, "i"));
  }
  assert.match(sql, /status IN \('pending', 'approved', 'paused', 'rejected'\)/);
  assert.match(sql, /CHECK \(NOT enabled OR \(published AND destination_url IS NOT NULL\)\)/);
  assert.match(sql, /CHECK \(NOT published OR last_verified_at IS NOT NULL\)/);
  assert.match(sql, /UNIQUE \(program_id, external_conversion_ref\)/);
});

test("affiliate attribution schema avoids direct customer identifiers", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.doesNotMatch(sql, /\b(email|phone|full_name|ip_address|postal_address|bank_account)\b/i);
  assert.match(sql, /click_ref uuid NOT NULL DEFAULT gen_random_uuid\(\)/);
  assert.match(sql, /source_channel text NOT NULL/);
});

test("migration runner includes affiliate schema but excludes identity draft", async () => {
  const runner = await readFile(runnerUrl, "utf8");
  assert.match(runner, /003_affiliate_revenue/);
  assert.match(runner, /001_initial_schema/);
  assert.match(runner, /002_identity_sessions_draft\.sql remains intentionally excluded/);
  assert.match(runner, /if \(mode === "dry-run"\)/);
});
