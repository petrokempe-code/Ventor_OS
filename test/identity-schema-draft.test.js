import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../migrations/002_identity_sessions_draft.sql", import.meta.url), "utf8");

test("identity draft defines normalized users and constrained roles", () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(sql, /email = lower\(trim\(email\)\)/);
  assert.match(sql, /UNIQUE \(email\)/);
  assert.match(sql, /CHECK \(role IN \('owner', 'operator', 'viewer'\)\)/);
});

test("persistent sessions store token digests and enforce expiry bounds", () => {
  assert.match(sql, /token_hash char\(64\)/);
  assert.match(sql, /token_hash ~ '\^\[a-f0-9\]\{64\}\$'/);
  assert.match(sql, /idle_expires_at <= absolute_expires_at/);
  assert.match(sql, /revoked_at IS NULL/);
  assert.doesNotMatch(sql, /session_token\s+text/i);
});

test("MFA secrets are represented as authenticated-encryption material", () => {
  assert.match(sql, /encrypted_secret bytea NOT NULL/);
  assert.match(sql, /nonce bytea NOT NULL CHECK \(octet_length\(nonce\) = 12\)/);
  assert.match(sql, /auth_tag bytea NOT NULL CHECK \(octet_length\(auth_tag\) = 16\)/);
  assert.match(sql, /key_version text NOT NULL/);
  assert.match(sql, /last_accepted_time_step bigint/);
});

test("recovery codes are salted, hashed, and single-use", () => {
  assert.match(sql, /code_hash text NOT NULL/);
  assert.match(sql, /salt bytea NOT NULL/);
  assert.match(sql, /used_at timestamptz/);
  assert.match(sql, /WHERE used_at IS NULL/);
});
