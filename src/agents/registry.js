const definitions = [
  { id: "project-manager", name: "Project Manager", responsibility: "Objectives, milestones, task ownership, and dependencies." },
  { id: "developer", name: "Development Agent", responsibility: "Code changes, integrations, and technical documentation." },
  { id: "marketing", name: "Marketing Agent", responsibility: "Market research, positioning, content, and campaign proposals." },
  { id: "sales", name: "Sales Agent", responsibility: "Offer design, lead workflows, pipeline, and customer communication drafts." },
  { id: "finance", name: "Finance Agent", responsibility: "Budgets, unit economics, cash-flow, and KPI reporting." },
  { id: "quality", name: "Quality Agent", responsibility: "Test plans, verification, risk, and release gates." },
  { id: "automation", name: "Automation Agent", responsibility: "Repeatable workflows, schedules, and operational reporting." }
];

const registry = Object.freeze(definitions.map((agent) => Object.freeze(agent)));

export function listAgents() {
  return registry;
}

export function getAgent(agentId) {
  return registry.find((agent) => agent.id === agentId);
}
