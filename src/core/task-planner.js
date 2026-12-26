import { getAgent } from "../agents/registry.js";

const actionClasses = new Set([
  "internal",
  "external",
  "financial",
  "production",
  "destructive"
]);

const approvalRequiredClasses = new Set([
  "external",
  "financial",
  "production",
  "destructive"
]);

/**
 * Create a task plan only. This function never executes tools or side effects.
 */
export function planTask(input) {
  if (!input || typeof input !== "object") {
    throw new TypeError("Task input must be an object.");
  }

  const { id, title, agentId, actionClass } = input;
  const agent = getAgent(agentId);

  if (!agent) {
    throw new Error(`Unknown agentId: ${String(agentId)}`);
  }

  if (!actionClasses.has(actionClass)) {
    throw new Error(`Unknown actionClass: ${String(actionClass)}`);
  }

  const approvalRequired = approvalRequiredClasses.has(actionClass);

  return Object.freeze({
    id,
    title,
    agentId: agent.id,
    actionClass,
    approvalRequired,
    status: approvalRequired ? "pending_approval" : "ready"
  });
}
