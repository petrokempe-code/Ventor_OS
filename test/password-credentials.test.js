import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/auth/password-credentials.js";

test("hashes passwords with a unique salt and verifies only the matching password", async () => {
  const first = await hashPassword("Correct horse battery staple 2026!");
  const second = await hashPassword("Correct horse battery staple 2026!");

  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  assert.equal(await verifyPassword("Correct horse battery staple 2026!", first), true);
  assert.equal(await verifyPassword("Incorrect horse battery staple 2026!", first), false);
});

test("rejects weak or invalid passwords before hashing", async () => {
  await assert.rejects(hashPassword("short"), /12 characters/);
  await assert.rejects(hashPassword("x".repeat(1025)), /1024 characters/);
  await assert.rejects(hashPassword(""), /12 characters/);
});

test("malformed or unsupported stored hashes fail closed", async () => {
  assert.equal(await verifyPassword("Correct horse battery staple 2026!", "not-a-hash"), false);
  assert.equal(await verifyPassword("Correct horse battery staple 2026!", "scrypt$999999999$8$1$abc$def"), false);
  assert.equal(await verifyPassword("Correct horse battery staple 2026!", null), false);
});

test("does not accept malformed password inputs during verification", async () => {
  const encoded = await hashPassword("Correct horse battery staple 2026!");
  assert.equal(await verifyPassword(null, encoded), false);
  assert.equal(await verifyPassword("x".repeat(1025), encoded), false);
});
