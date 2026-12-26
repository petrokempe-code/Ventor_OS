import test from "node:test";
import assert from "node:assert/strict";
import { createTaskRepository } from "../src/repositories/task-repository.js";

function fakePool({ failOnAudit = false } = {}) {
  const calls = [];
  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes("INSERT INTO approval_requests")) {
        return { rows: [{ id: "approval-id", task_id: values[0], requested_by: values[1], request_reason: values[2], status: "pending" }] };
      }
      if (sql.includes("INSERT INTO tasks")) {
        return { rows: [{ id: values[0], status: values[5], title: values[2] }] };
      }
      if (failOnAudit && sql.includes("INSERT INTO audit_events")) {
        throw new Error("audit write failed");
      }
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: "RELEASE", values: [] }); }
  };
  return {
    calls,
    async connect() { return client; },
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows: [] };
    }
  };
}

test("task creation persists policy-derived status and audit event in one transaction", async () => {
  const pool = fakePool();
  const repository = createTaskRepository({ pool });
  const task = await repository.createTask({
    id: "00000000-0000-4000-8000-000000000001",
    title: "Send customer campaign",
    agentId: "marketing",
    actionClass: "external",
    createdBy: "owner"
  });

  assert.equal(task.status, "pending_approval");
  assert.equal(pool.calls[0].sql, "BEGIN");
  assert.ok(pool.calls.some((call) => call.sql.includes("INSERT INTO audit_events")));
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("task creation rolls back if audit persistence fails", async () => {
  const pool = fakePool({ failOnAudit: true });
  const repository = createTaskRepository({ pool });

  await assert.rejects(
    repository.createTask({
      title: "Internal task",
      agentId: "developer",
      actionClass: "internal",
      createdBy: "owner"
    }),
    /audit write failed/
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("task creation requires an actor identity", async () => {
  const pool = fakePool();
  const repository = createTaskRepository({ pool });
  await assert.rejects(
    repository.createTask({ title: "x", agentId: "developer", actionClass: "internal" }),
    /createdBy is required/
  );
  assert.equal(pool.calls.length, 0);
});

test("protected task and separate approval request are persisted in the same transaction", async () => {
  const pool = fakePool();
  const repository = createTaskRepository({ pool });
  const task = await repository.createTask({
    id: "00000000-0000-4000-8000-000000000002",
    title: "Send external campaign",
    agentId: "marketing",
    actionClass: "external",
    createdBy: "owner"
  });

  assert.equal(task.status, "pending_approval");
  assert.equal(task.approval.id, "approval-id");
  assert.ok(pool.calls.some((call) => call.sql.includes("INSERT INTO approval_requests")));
  assert.ok(pool.calls.filter((call) => call.sql.includes("INSERT INTO audit_events")).length >= 2);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

for (const actionClass of ["external", "financial", "production", "destructive"]) {
  test(`${actionClass} task receives its own pending approval record`, async () => {
    const pool = fakePool();
    const repository = createTaskRepository({ pool });
    const task = await repository.createTask({
      id: "00000000-0000-4000-8000-000000000003",
      title: `Controlled ${actionClass} task`,
      agentId: "quality",
      actionClass,
      createdBy: "owner"
    });
    assert.equal(task.status, "pending_approval");
    assert.equal(task.approval.status, "pending");
    assert.ok(task.approval.request_reason.includes(actionClass));
    assert.ok(pool.calls.some((call) => call.sql.includes("INSERT INTO approval_requests")));
    assert.equal(pool.calls.at(-2).sql, "COMMIT");
  });
}
