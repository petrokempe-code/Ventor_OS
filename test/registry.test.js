import test from "node:test";
import assert from "node:assert/strict";
import { getAgent, listAgents } from "../src/agents/registry.js";

test("registry contains the seven approved specialist roles exactly once", () => {
  const ids = listAgents().map((agent) => agent.id);
  assert.deepEqual(ids, [
    "project-manager",
    "developer",
    "marketing",
    "sales",
    "finance",
    "quality",
    "automation"
  ]);
  assert.equal(new Set(ids).size, 7);
});

test("agent lookup returns a definition and unknown IDs return undefined", () => {
  assert.equal(getAgent("finance").name, "Finance Agent");
  assert.equal(getAgent("not-an-agent"), undefined);
});
