import { randomUUID } from "node:crypto";
import { planTask } from "../core/task-planner.js";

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

export function createTaskRepository({ pool }) {
  if (!pool || typeof pool.connect !== "function" || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible pool is required.");
  }

  return Object.freeze({
    async createTask(input) {
      requireActor(input?.createdBy, "createdBy");
      const id = input.id ?? randomUUID();
      const planned = planTask({
        id,
        title: input.title,
        agentId: input.agentId,
        actionClass: input.actionClass
      });

      return inTransaction(pool, async (client) => {
        const inserted = await client.query(
          `INSERT INTO tasks
            (id, project_id, title, agent_id, action_class, status, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, project_id, title, agent_id, action_class, status, created_by, created_at, updated_at`,
          [planned.id, input.projectId ?? null, planned.title, planned.agentId, planned.actionClass, planned.status, input.createdBy]
        );

        await client.query(
          `INSERT INTO audit_events
            (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, 'task.created', 'task', $2, $3::jsonb)`,
          [input.createdBy, planned.id, JSON.stringify({
            agentId: planned.agentId,
            actionClass: planned.actionClass,
            status: planned.status,
            approvalRequired: planned.approvalRequired
          })]
        );

        if (!planned.approvalRequired) return inserted.rows[0];

        const approvalResult = await client.query(
          `INSERT INTO approval_requests (task_id, requested_by, request_reason)
           VALUES ($1::uuid, $2, $3)
           RETURNING id, task_id, requested_by, request_reason, status, requested_at`,
          [planned.id, input.createdBy, `Separate approval required for ${planned.actionClass} action.`]
        );
        const approval = approvalResult.rows[0] ?? null;
        await client.query(
          `INSERT INTO audit_events
            (actor_type, actor_id, event_type, entity_type, entity_id, payload)
           VALUES ('user', $1, 'approval.requested', 'approval_request', $2, $3::jsonb)`,
          [input.createdBy, approval?.id ?? planned.id, JSON.stringify({
            taskId: planned.id, actionClass: planned.actionClass
          })]
        );

        return { ...inserted.rows[0], approval };
      });
    },

    async listTasks({ projectId = null, limit = 50 } = {}) {
      const boundedLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
      const result = await pool.query(
        `SELECT id, project_id, title, agent_id, action_class, status, created_by, created_at, updated_at
         FROM tasks
         WHERE ($1::uuid IS NULL OR project_id = $1::uuid)
         ORDER BY created_at DESC
         LIMIT $2`,
        [projectId, boundedLimit]
      );
      return result.rows;
    }
  });
}
