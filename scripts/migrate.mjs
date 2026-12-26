import { readFile } from "node:fs/promises";
import { createDatabasePool } from "../src/db/pool.js";
import { getMigrationMode } from "../src/db/migration-mode.js";

const mode = getMigrationMode(process.argv.slice(2));
const migrationVersion = "001_initial_schema";

if (mode === "dry-run") {
  process.stdout.write(
    `Dry run only. Migration ${migrationVersion} was not applied and no database connection was opened.\n`
  );
  process.stdout.write("To apply after reviewing the SQL and confirming a backup, run: npm run migrate -- --apply\n");
  process.exit(0);
}

const migrationSql = await readFile(
  new URL("../migrations/001_initial_schema.sql", import.meta.url),
  "utf8"
);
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

    const existing = await client.query(
      "SELECT version FROM schema_migrations WHERE version = $1",
      [migrationVersion]
    );

    if (existing.rowCount > 0) {
      process.stdout.write(`Migration ${migrationVersion} already applied.\n`);
    } else {
      await client.query(migrationSql);
      await client.query(
        "INSERT INTO schema_migrations (version) VALUES ($1)",
        [migrationVersion]
      );
      process.stdout.write(`Migration ${migrationVersion} applied.\n`);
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
