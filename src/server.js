import { createDashboardServer } from "./dashboard/server.js";
import { createDatabasePool } from "./db/pool.js";
import { createSessionManager } from "./auth/session-manager.js";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const host = process.env.HOST ?? "127.0.0.1";
const sessions = createSessionManager({
  username: process.env.DASHBOARD_USERNAME,
  password: process.env.DASHBOARD_PASSWORD,
  secureCookies: process.env.NODE_ENV === "production"
});
const pool = process.env.DATABASE_URL ? createDatabasePool() : null;
const server = createDashboardServer({ pool, sessions });

server.listen(port, host, () => {
  process.stdout.write(`VENTURE OS dashboard listening on http://${host}:${port}\n`);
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
