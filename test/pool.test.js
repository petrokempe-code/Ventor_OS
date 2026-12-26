import test from "node:test";
import assert from "node:assert/strict";
import { getDatabaseConfig } from "../src/db/pool.js";

test("database config accepts a TLS-enabled PostgreSQL URL", () => {
  const config = getDatabaseConfig({
    DATABASE_URL: "postgresql://test-user:test-password@db.example.test/app?sslmode=require"
  });
  assert.equal(config.max, 5);
  assert.equal(config.application_name, "venture-os");
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(Object.keys(config).includes("password"), false);
});

test("database config rejects missing, malformed, non-PostgreSQL, and non-TLS URLs", () => {
  assert.throws(() => getDatabaseConfig({}), /DATABASE_URL is required/);
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "https://example.test" }),
    /must use the postgres/
  );
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "not-a-url" }),
    /valid PostgreSQL connection URL/
  );
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "postgresql://user:pass@db.example.test/app" }),
    /must enable TLS/
  );
});
