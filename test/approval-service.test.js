import test from "node:test";
import assert from "node:assert/strict";
import { createApprovalService } from "../src/services/approval-service.js";

function fakePool({ taskStatus = "pending_approval", approvalStatus = "pending" } = {}) {
  const calls = [];
  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes("SELECT id, status FROM tasks")) {
        return { rows: [{ id: values[0], status: taskStatus }] };
      }
      if (sql.includes("INSERT INTO approval_requests")) {
        return { rows: [{ id: "approval-1", task_id: values[0], status: "pending" }] };
      }
      if (sql.includes("SELECT ar.id")) {
        return { rows: [{
          id: values[0],
          task_id: "task-1",
          status: approvalStatus,
          task_status: taskStatus
        }] };
      }
      if (sql.includes("UPDATE approval_requests")) {
        return { rows: [{ id: values[0], status: values[1], decided_by: values[2] }] };
      }
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: "RELEASE", values: [] }); }
  };
  return { calls, async connect() { return client; } };
}

test("approval request is recorded only for tasks awaiting approval", async () => {
  const pool = fakePool();
  const service = createApprovalService({ pool });
  const approval = await service.requestApproval({
    taskId: "task-1",
    requestedBy: "owner",
    reason: "Review before sending"
  });
  assert.equal(approval.status, "pending");
  assert.ok(pool.calls.some((call) => call.sql.includes("INSERT INTO audit_events")));
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("approval request rejects tasks not pending approval", async () => {
  const pool = fakePool({ taskStatus: "ready" });
  const service = createApprovalService({ pool });
  await assert.rejects(
    service.requestApproval({ taskId: "task-1", requestedBy: "owner" }),
    /only be requested/
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
  assert.ok(!pool.calls.some((call) => call.sql.includes("INSERT INTO approval_requests")));
});

test("approval decision updates request, task, and audit atomically", async () => {
  const pool = fakePool();
  const service = createApprovalService({ pool });
  const result = await service.decideApproval({
    approvalId: "approval-1",
    decision: "approved",
    decidedBy: "owner",
    reason: "Reviewed"
  });
  assert.equal(result.status, "approved");
  assert.ok(pool.calls.some((call) => call.sql.includes("UPDATE tasks")));
  assert.ok(pool.calls.some((call) => call.sql.includes("INSERT INTO audit_events")));
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("non-pending approval decisions fail closed", async () => {
  const pool = fakePool({ approvalStatus: "approved", taskStatus: "approved" });
  const service = createApprovalService({ pool });
  await assert.rejects(
    service.decideApproval({
      approvalId: "approval-1",
      decision: "rejected",
      decidedBy: "owner"
    }),
    /Only a pending approval/
  );
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
});

test("unsupported decisions are rejected before database access", async () => {
  const pool = fakePool();
  const service = createApprovalService({ pool });
  await assert.rejects(
    service.decideApproval({
      approvalId: "approval-1",
      decision: "maybe",
      decidedBy: "owner"
    }),
    /decision must be approved or rejected/
  );
  assert.equal(pool.calls.length, 0);
});
