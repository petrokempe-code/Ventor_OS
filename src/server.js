import { createDashboardServer } from "./dashboard/server.js";
import { createDatabasePool } from "./db/pool.js";
import { createSessionManager } from "./auth/session-manager.js";
import { getRuntimeConfig } from "./config/runtime-config.js";

const config = getRuntimeConfig();
const sessions = createSessionManager({
  username: process.env.DASHBOARD_USERNAME,
  password: process.env.DASHBOARD_PASSWORD,
  secureCookies: config.secureCookies
});
const pool = config.databaseConfigured ? createDatabasePool() : null;
const server = createDashboardServer({ pool, sessions });

server.listen(config.port, config.host, () => {
  process.stdout.write(`VENTURE OS dashboard listening on http://${config.host}:${config.port}\n`);
  if (!pool) {
    process.stdout.write("Database not configured; portfolio counts will be shown as unavailable.\n");
  }
});

async function shutdown() {
  server.close(async () => {
    if (pool) await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
