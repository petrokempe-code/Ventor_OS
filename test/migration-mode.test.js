import test from "node:test";
import assert from "node:assert/strict";
import { getMigrationMode } from "../src/db/migration-mode.js";

test("migration defaults to a non-mutating dry run", () => {
  assert.equal(getMigrationMode([]), "dry-run");
});

test("migration requires the explicit apply flag to mutate a database", () => {
  assert.equal(getMigrationMode(["--apply"]), "apply");
});

test("migration rejects unknown flags", () => {
  assert.throws(() => getMigrationMode(["--force"]), /Unsupported migration argument/);
});

test("migration rejects contradictory flags", () => {
  assert.throws(() => getMigrationMode(["--apply", "--dry-run"]), /Choose either/);
});
