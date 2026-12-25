import { getDatabaseConfig } from "../db/pool.js";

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

  return Object.freeze({
    nodeEnv,
    host: host.trim(),
    port,
    secureCookies: nodeEnv === "production",
    databaseConfigured: Boolean(env.DATABASE_URL)
  });
}
