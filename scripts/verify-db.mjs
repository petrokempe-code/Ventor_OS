import { createDatabasePool } from "../src/db/pool.js";
import { verifyDatabase } from "../src/db/verify.js";

let pool;

try {
  pool = createDatabasePool();
  const identity = await verifyDatabase(pool);
  process.stdout.write("Database connection verified (read-only).\n");
  process.stdout.write(`${JSON.stringify(identity, null, 2)}\n`);
} catch {
  process.stderr.write(
    "Database verification failed. Check DATABASE_URL, network access, and TLS configuration.\n"
  );
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}
