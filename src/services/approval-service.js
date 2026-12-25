function requireActor(actorId, label) {
  if (typeof actorId !== "string" || actorId.trim() === "") {
    throw new TypeError(`${label} is required.`);
  }
}

async function inTransaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throw error;
  } finally {
    client.release();
  }
}

export function createApprovalService({ pool }) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }

  return Object.freeze({
    async requestApproval({ taskId, requestedBy, reason = "" }) {
      requireActor(requestedBy, "requestedBy");
      if (typeof taskId !== "string" || taskId.trim() === "") {
        throw new TypeError("taskId is required.");
      }

      return inTransaction(pool, async (client) => {
        const taskResult = await client.query(
          "SELECT id, status FROM tasks WHERE id = $1::uuid FOR UPDATE",
          [taskId]
        );
        const task = taskResult.rows[0];
        if (!task || task.status !== "pending_approval") {
          throw new Error("Approval can only be requested for an existing task pending approval.");
        }

        const approvalResult = await client.query(
          `INSERT INTO approval_requests (task_id, requested_by, request_reason)
           VALUES ($1::uuid, $2, $3)
           RETURNING id, task_id, requested_by, request_reason, status, requested_at`,
          [taskId, requestedBy, reason]
        );
        const approval = approvalResult.rows[0];

        await client.query(
          `INSERT INTO audit_events
            (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, 'approval.requested', 'approval_request', $2, $3::jsonb)`,
          [requestedBy, approval.id, JSON.stringify({ taskId })]
        );

        return approval;
      });
    },

    async decideApproval({ approvalId, decision, decidedBy, reason = "" }) {
      requireActor(decidedBy, "decidedBy");
      if (!["approved", "rejected"].includes(decision)) {
        throw new TypeError("decision must be approved or rejected.");
      }
      if (typeof approvalId !== "string" || approvalId.trim() === "") {
        throw new TypeError("approvalId is required.");
      }

      return inTransaction(pool, async (client) => {
        const selected = await client.query(
          `SELECT ar.id, ar.task_id, ar.status, t.status AS task_status
           FROM approval_requests ar
           JOIN tasks t ON t.id = ar.task_id
           WHERE ar.id = $1::uuid
           FOR UPDATE OF ar, t`,
          [approvalId]
        );
        const approval = selected.rows[0];
        if (!approval || approval.status !== "pending" || approval.task_status !== "pending_approval") {
          throw new Error("Only a pending approval request for a task awaiting approval can be decided.");
        }

        const updatedApproval = await client.query(
          `UPDATE approval_requests
           SET status = $2, decided_by = $3, decision_reason = $4, decided_at = now()
           WHERE id = $1::uuid
           RETURNING id, task_id, status, decided_by, decision_reason, decided_at`,
          [approvalId, decision, decidedBy, reason]
        );

        await client.query(
          "UPDATE tasks SET status = $2, updated_at = now() WHERE id = $1::uuid",
          [approval.task_id, decision]
        );

        await client.query(
          `INSERT INTO audit_events
            (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, $2, 'approval_request', $3, $4::jsonb)`,
          [decidedBy, `approval.${decision}`, approvalId, JSON.stringify({
            taskId: approval.task_id,
            reason
          })]
        );

        return updatedApproval.rows[0];
      });
    }
  });
}
