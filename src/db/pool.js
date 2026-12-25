import { Pool } from "pg";

export function getDatabaseConfig(env = process.env) {
  const connectionString = env.DATABASE_URL;

  if (typeof connectionString !== "string" || connectionString.trim() === "") {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL.");
  }

  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
  }

  if (!parsed.hostname) {
    throw new Error("DATABASE_URL must include a database host.");
  }

  const sslMode = parsed.searchParams.get("sslmode");
  if (!["require", "verify-ca", "verify-full"].includes(sslMode)) {
    throw new Error("DATABASE_URL must enable TLS with sslmode=require or stronger.");
  }

  return Object.freeze({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "venture-os",
    ssl: Object.freeze({ rejectUnauthorized: true })
  });
}

export function createDatabasePool(env = process.env) {
  return new Pool(getDatabaseConfig(env));
}
