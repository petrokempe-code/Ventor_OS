import { createDatabasePool } from "../src/db/pool.js";
import { bootstrapInitialOwner, validateOwnerBootstrapInput } from "../src/auth/owner-bootstrap.js";

const mode = process.argv[2];
if (mode !== "--dry-run" && mode !== "--apply") {
  process.stderr.write("Usage: OWNER_EMAIL=... OWNER_PASSWORD=... npm run bootstrap:owner -- --dry-run|--apply\n");
  process.exit(2);
}

let input;
try {
  input = validateOwnerBootstrapInput(process.env.OWNER_EMAIL, process.env.OWNER_PASSWORD);
} catch (error) {
  process.stderr.write(error.message + "\n");
  process.exit(2);
}

if (mode === "--dry-run") {
  process.stdout.write("Dry run only. No database connection was opened and no account was created.\n");
  process.stdout.write(`Validated owner email: ${input.email}\n`);
  process.stdout.write("The apply mode requires migration 002 to have been separately reviewed and applied.\n");
  process.exit(0);
}

let pool;
try {
  pool = createDatabasePool();
  const client = await pool.connect();
  try {
    const owner = await bootstrapInitialOwner({
      client,
      email: input.email,
      password: input.password
    });
    process.stdout.write(`Initial owner created: ${owner.email} (${owner.userId})\n`);
  } finally {
    client.release();
  }
} catch (error) {
  process.stderr.write((error.code === "OWNER_ALREADY_EXISTS"
    ? error.message
    : "Owner bootstrap failed. Verify the schema and database configuration; no credentials were logged.") + "\n");
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}
