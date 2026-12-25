import { createDatabasePool } from "../src/db/pool.js";
import { verifyDatabaseConnection } from "../src/db/connection-check.js";

let pool;
try {
  pool = createDatabasePool();
  await verifyDatabaseConnection(pool);
  process.stdout.write("Neon/PostgreSQL connectivity check passed (read-only SELECT 1).\n");
} catch {
  process.stderr.write("Database connectivity check failed. Verify the configured secret and network access. No connection details were logged.\n");
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}
