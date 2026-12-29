import { readFile } from "node:fs/promises";
import { createDatabasePool } from "../src/db/pool.js";
import { getMigrationMode } from "../src/db/migration-mode.js";

const migrations = [
  { version: "001_initial_schema", file: "001_initial_schema.sql" },
  { version: "003_affiliate_revenue", file: "003_affiliate_revenue.sql" },
  { version: "004_affiliate_import_audit", file: "004_affiliate_import_audit.sql" },
  { version: "005_affiliate_audit_immutability", file: "005_affiliate_audit_immutability.sql" },
  { version: "006_affiliate_preview_commit_idempotency", file: "006_affiliate_preview_commit_idempotency.sql" },
  { version: "007_login_rate_limits", file: "007_login_rate_limits.sql" }
];

const mode = getMigrationMode(process.argv.slice(2));

if (mode === "dry-run") {
  process.stdout.write("Dry run only. The following migrations were not applied and no database connection was opened:\n");
  for (const migration of migrations) {
    process.stdout.write(`- ${migration.version}\n`);
  }
  process.stdout.write("Migration 002_identity_sessions_draft.sql remains intentionally excluded.\n");
  process.stdout.write("To apply after reviewing the SQL and confirming a backup, run: npm run migrate -- --apply\n");
  process.exit(0);
}

const pool = createDatabasePool();

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(731942, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    for (const migration of migrations) {
      const existing = await client.query(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [migration.version]
      );

      if (existing.rowCount > 0) {
        process.stdout.write(`Migration ${migration.version} already applied.\n`);
        continue;
      }

      const migrationSql = await readFile(
        new URL(`../migrations/${migration.file}`, import.meta.url),
        "utf8"
      );
      await client.query(migrationSql);
      await client.query(
        "INSERT INTO schema_migrations (version) VALUES ($1)",
        [migration.version]
      );
      process.stdout.write(`Migration ${migration.version} applied.\n`);
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
