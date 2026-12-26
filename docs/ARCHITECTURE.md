# VENTURE OS Architecture — Phase 1

## Runtime boundary

Phase 1 is a dependency-light Node.js 22+ ES-module package. It is an orchestration kernel, not yet a web application or autonomous agent runtime.

## Modules

- `src/agents/registry.js`: canonical immutable list of seven specialist roles; exports `listAgents()` and `getAgent(agentId)`.
- `src/core/task-planner.js`: pure planning boundary; exports `planTask(input)`. It resolves an agent, checks the action class, and derives approval state.
- `test/`: Node's built-in test runner coverage for registry, routing, approval gates, and build output.
- `scripts/check.mjs`: syntax-checks project JavaScript files without third-party dependencies.
- `scripts/build.mjs`: copies `src/` into `dist/src/` as a reproducible build artifact.
- `.github/workflows/ci.yml`: runs tests, syntax checks, and build on branch pushes and pull requests.

## Task-planning flow

1. A caller supplies task ID, title, agent ID, and action class.
2. The planner resolves the agent from the registry.
3. Unknown agents or action classes throw errors; no fallback agent or permissive action class exists.
4. Internal work is returned with status `ready`.
5. External, financial, production, and destructive work is returned with status `pending_approval`.
6. The planner returns data only. It does not execute tools, send messages, charge customers, change production systems, or mutate databases.

## Approval boundary

The Phase 1 planner is a policy classifier, not an authorization service. A later execution adapter must verify a durable, actor-attributed approval before any gated action can run. Approval records, identity, expiry, revocation, and audit events are future requirements and must be designed before enabling execution.

## Local verification

Requires Node.js 22 or newer:

```bash
npm test
npm run check
npm run build
```

No external package installation is required.
