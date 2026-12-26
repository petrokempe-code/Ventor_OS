import test from "node:test";
import assert from "node:assert/strict";
import { planTask } from "../src/core/task-planner.js";

test("internal work is planned as ready without approval", () => {
  const task = planTask({
    id: "task-001",
    title: "Draft project brief",
    agentId: "project-manager",
    actionClass: "internal"
  });
  assert.deepEqual(task, {
    id: "task-001",
    title: "Draft project brief",
    agentId: "project-manager",
    actionClass: "internal",
    approvalRequired: false,
    status: "ready"
  });
});

for (const actionClass of ["external", "financial", "production", "destructive"]) {
  test(`${actionClass} actions remain pending approval`, () => {
    const task = planTask({
      id: `task-${actionClass}`,
      title: "Controlled action",
      agentId: "quality",
      actionClass
    });
    assert.equal(task.approvalRequired, true);
    assert.equal(task.status, "pending_approval");
  });
}

test("unknown agent IDs fail closed", () => {
  assert.throws(
    () => planTask({ id: "x", title: "x", agentId: "unknown", actionClass: "internal" }),
    /Unknown agentId/
  );
});

test("unknown action classes fail closed", () => {
  assert.throws(
    () => planTask({ id: "x", title: "x", agentId: "developer", actionClass: "execute-anything" }),
    /Unknown actionClass/
  );
});

test("missing task input is rejected", () => {
  assert.throws(() => planTask(null), /Task input must be an object/);
});
