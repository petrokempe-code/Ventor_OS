import { getDatabaseConfig } from "../db/pool.js";

const DUMMY_HASH_PATTERN = /^scrypt\\$32768\\$8\\$1\\$[A-Za-z0-9_-]{22}\\$[A-Za-z0-9_-]{86}$/;

export function getRuntimeConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? "development";
  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production.");
  }

  const host = env.HOST ?? "127.0.0.1";
  if (typeof host !== "string" || host.trim() === "") {
    throw new Error("HOST must be a non-empty hostname or IP address.");
  }

  const rawPort = env.PORT ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  if (nodeEnv === "production" && !env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production.");
  }

  if (env.DATABASE_URL) getDatabaseConfig(env);

  const rawIdentityAuth = env.IDENTITY_AUTH_ENABLED ?? "false";
  if (rawIdentityAuth !== "true" && rawIdentityAuth !== "false") {
    throw new Error("IDENTITY_AUTH_ENABLED must be true or false.");
  }
  const identityAuthEnabled = rawIdentityAuth === "true";

  if (identityAuthEnabled) {
    if (nodeEnv === "production") {
      throw new Error("Identity authentication cannot be enabled in production until a distributed rate limiter and production rollout are configured.");
    }
    if (!env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required when identity authentication is enabled.");
    }
    if (typeof env.IDENTITY_DUMMY_PASSWORD_HASH !== "string" ||
        !DUMMY_HASH_PATTERN.test(env.IDENTITY_DUMMY_PASSWORD_HASH)) {
      throw new Error("IDENTITY_DUMMY_PASSWORD_HASH must be a valid precomputed scrypt hash.");
    }
  }

  return Object.freeze({
    nodeEnv,
    host: host.trim(),
    port,
    secureCookies: nodeEnv === "production",
    databaseConfigured: Boolean(env.DATABASE_URL),
    identityAuthEnabled
  });
}
