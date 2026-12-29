import { createDashboardServer } from "./dashboard/server.js";
import { createDatabasePool } from "./db/pool.js";
import { createSessionManager } from "./auth/session-manager.js";
import { createPersistentSessionStore } from "./auth/persistent-session-store.js";
import { createAuthenticationService } from "./auth/authentication-service.js";
import { createLoginRateLimiter } from "./auth/login-rate-limiter.js";
import { getRuntimeConfig } from "./config/runtime-config.js";

const config = getRuntimeConfig();
const sessions = createSessionManager({
  username: process.env.DASHBOARD_USERNAME,
  password: process.env.DASHBOARD_PASSWORD,
  secureCookies: config.secureCookies
});
const pool = config.databaseConfigured ? createDatabasePool() : null;

let identityAuth = null;
if (config.identityAuthEnabled) {
  const identitySessions = createPersistentSessionStore({
    pool,
    secureCookies: config.secureCookies
  });
  const identityLoginLimiter = createLoginRateLimiter();
  const authentication = createAuthenticationService({
    pool,
    sessions: identitySessions,
    dummyPasswordHash: process.env.IDENTITY_DUMMY_PASSWORD_HASH,
    consumeRateLimit: async (key) => identityLoginLimiter.check(key).allowed
  });
  identityAuth = {
    authentication,
    sessions: identitySessions,
    loginLimiter: identityLoginLimiter
  };
}

const server = createDashboardServer({ pool, sessions, identityAuth });

server.listen(config.port, config.host, () => {
  process.stdout.write(`VENTURE OS dashboard listening on http://${config.host}:${config.port}\\n`);
  if (!pool) {
    process.stdout.write("Database not configured; portfolio counts will be shown as unavailable.\\n");
  }
  if (identityAuth) {
    process.stdout.write("Identity authentication routes enabled for non-production runtime only.\\n");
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
