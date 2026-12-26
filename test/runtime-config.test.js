import test from "node:test";
import assert from "node:assert/strict";
import { getRuntimeConfig } from "../src/config/runtime-config.js";

const databaseUrl = "postgresql://app:secret@db.example.test/venture?sslmode=require";

test("runtime config defaults to a local development binding", () => {
  assert.deepEqual(getRuntimeConfig({}), {
    nodeEnv: "development",
    host: "127.0.0.1",
    port: 3000,
    secureCookies: false,
    databaseConfigured: false
  });
});

test("runtime config enables secure cookies and requires a database in production", () => {
  assert.throws(() => getRuntimeConfig({ NODE_ENV: "production" }), /DATABASE_URL is required in production/);
  assert.deepEqual(getRuntimeConfig({ NODE_ENV: "production", DATABASE_URL: databaseUrl }), {
    nodeEnv: "production",
    host: "127.0.0.1",
    port: 3000,
    secureCookies: true,
    databaseConfigured: true
  });
});

test("runtime config rejects invalid port and environment values", () => {
  assert.throws(() => getRuntimeConfig({ PORT: "0" }), /PORT must be an integer/);
  assert.throws(() => getRuntimeConfig({ PORT: "65536" }), /PORT must be an integer/);
  assert.throws(() => getRuntimeConfig({ PORT: "3000.5" }), /PORT must be an integer/);
  assert.throws(() => getRuntimeConfig({ NODE_ENV: "prod" }), /NODE_ENV must be/);
});

test("runtime config validates a configured PostgreSQL URL without echoing credentials", () => {
  assert.throws(
    () => getRuntimeConfig({ DATABASE_URL: "postgresql://app:secret@db.example.test/venture" }),
    /must enable TLS/
  );
});
