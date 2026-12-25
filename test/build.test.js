import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("built planner preserves approval policy", async () => {
  const build = spawnSync(process.execPath, ["scripts/build.mjs"], { encoding: "utf8" });
  assert.equal(build.status, 0, build.stderr || "Build command failed.");

  const { planTask } = await import("../dist/src/core/task-planner.js");
  const internal = planTask({
    id: "build-internal",
    title: "Check generated module",
    agentId: "developer",
    actionClass: "internal"
  });
  const financial = planTask({
    id: "build-financial",
    title: "Check financial approval",
    agentId: "finance",
    actionClass: "financial"
  });

  assert.equal(internal.status, "ready");
  assert.equal(financial.status, "pending_approval");
});
