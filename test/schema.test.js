import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schema = await readFile(new URL("../migrations/001_initial_schema.sql", import.meta.url), "utf8");
const runner = await readFile(new URL("../scripts/migrate.mjs", import.meta.url), "utf8");

test("initial schema contains portfolio, task, approval, and audit tables", () => {
  for (const table of ["businesses", "projects", "tasks", "approval_requests", "audit_events"]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test("schema enforces approval gates and immutable audit events", () => {
    assert.match(schema, /action_class\s*=\s*'internal'[\s\S]*?status\s+NOT\s+IN\s*\(\s*'pending_approval'/);
  assert.match(schema, /approval_requests_one_pending_per_task_idx/);
  assert.match(schema, /BEFORE UPDATE OR DELETE ON audit_events/);
});

test("migration runner uses a ledger, advisory lock, and explicit DATABASE_URL pool", () => {
  assert.match(runner, /schema_migrations/);
  assert.match(runner, /pg_advisory_xact_lock/);
  assert.match(runner, /createDatabasePool/);
});

const loginRateLimitSchema = await readFile(new URL("../migrations/007_login_rate_limits.sql", import.meta.url), "utf8");

test("login rate-limit schema stores only keyed digests and supports expiry", () => {
  assert.match(loginRateLimitSchema, /key_hash char\(64\) PRIMARY KEY/);
  assert.match(loginRateLimitSchema, /blocked_until timestamptz/);
  assert.match(loginRateLimitSchema, /failures integer NOT NULL CHECK \(failures > 0\)/);
  assert.match(runner, /007_login_rate_limits/);
});
