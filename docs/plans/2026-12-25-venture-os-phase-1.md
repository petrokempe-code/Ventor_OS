# VENTURE OS Phase 1 Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a tested, approval-aware orchestration kernel that registers seven specialist roles and creates safe task plans without executing external actions.

**Architecture:** A dependency-light Node.js ES-module package exposes a canonical agent registry and a pure task-planning function. The planner enforces a fail-closed approval policy; GitHub Actions runs the same test, syntax-check, and build commands used locally.

**Tech Stack:** Node.js 22+, JavaScript ES modules, node:test, npm, GitHub Actions.

## Global Constraints

- The orchestrator is the sole coordination boundary; specialist agents are bounded modules.
- Phase 1 plans tasks only and performs no external, financial, production, or destructive action.
- External, financial, production, and destructive task classes require explicit approval.
- Secrets are never committed; runtime integrations use environment variables.
- No deployment, revenue, or production-readiness claim is permitted without evidence.
- The current staging repository is `petrokempe-code/Ventor_OS`; do not overwrite existing skill files.
- Proposed application paths below are new Phase 1 paths, not pre-existing repository conventions.

---

### Task 1: Define the agent registry and approval-aware task planner

**Files:**
- Create: `package.json`
- Create: `src/agents/registry.js`
- Create: `src/core/task-planner.js`
- Test: `test/registry.test.js`
- Test: `test/task-planner.test.js`

**Interfaces:**
- `listAgents(): ReadonlyArray<AgentDefinition>`
- `getAgent(agentId: string): AgentDefinition | undefined`
- `planTask(input: { id: string, title: string, agentId: string, actionClass: ActionClass }): PlannedTask`
- `ActionClass = 'internal' | 'external' | 'financial' | 'production' | 'destructive'`
- `PlannedTask = { id, title, agentId, actionClass, approvalRequired, status }`

- [ ] **Step 1: Add focused failing tests**

Assert that the registry contains exactly the seven approved IDs once each; lookups return the expected role and unknown IDs return undefined. Assert that an internal task is `ready`, each of the four gated classes is `pending_approval` with `approvalRequired: true`, and unknown agent IDs or action classes throw descriptive errors.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm test`  
Expected: test runner reports missing module exports or missing implementation before source files are added.

- [ ] **Step 3: Implement the minimum behavior**

Create immutable registry entries for project-manager, developer, marketing, sales, finance, quality, and automation. Implement a pure planner that validates the agent and action class, preserves the supplied task ID/title, derives approvalRequired from the action class, and never invokes tools or performs the task.

- [ ] **Step 4: Verify the focused pass**

Run: `npm test`  
Expected: all registry and planner tests pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm run check`  
Expected: all JavaScript files under src, test, and scripts pass Node syntax checking.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add package.json src/agents/registry.js src/core/task-planner.js test/registry.test.js test/task-planner.test.js
git commit -m "feat: add approval-aware task planning kernel"
```

### Task 2: Add reproducible build and continuous integration

**Files:**
- Create: `scripts/check.mjs`
- Create: `scripts/build.mjs`
- Create: `.github/workflows/ci.yml`
- Modify: `package.json`

**Interfaces:**
- `npm test` runs Node's built-in test runner.
- `npm run check` syntax-checks project JavaScript files.
- `npm run build` copies the source module tree into `dist/`.
- CI runs the three commands on pushes and pull requests targeting main or the feature branch.

- [ ] **Step 1: Add focused failing tests**

Add a build smoke test that imports the built planner and verifies that the internal action plan is ready and a financial action remains pending approval.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm test`  
Expected: the build smoke test fails because the build output does not exist yet.

- [ ] **Step 3: Implement the minimum behavior**

Implement a syntax checker using Node's `node:child_process` and `node:fs` APIs. Implement a build script that recreates `dist/` and copies `src/`. Add a Node 22 GitHub Actions workflow that installs no third-party packages and runs test, check, and build.

- [ ] **Step 4: Verify the focused pass**

Run: `npm test`  
Expected: all source and built-output tests pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm run check && npm run build && npm test`  
Expected: all commands exit 0 and `dist/` contains the built source modules.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add scripts/check.mjs scripts/build.mjs .github/workflows/ci.yml package.json test
git commit -m "ci: add reproducible checks for orchestration kernel"
```

### Task 3: Record project state and verification evidence

**Files:**
- Create: `docs/ARCHITECTURE.md`
- Create: `docs/PROJECT_STATUS.md`
- Create: `docs/VERIFICATION_PHASE_1.md`

**Interfaces:**
- Architecture documentation matches the implemented registry and planner exports.
- Status distinguishes completed, pending, and blocked milestones.
- Verification log records exact command, result, and CI run link when available.

- [ ] **Step 1: Add documentation acceptance checks**

Review the documented agent IDs, action classes, npm scripts, and workflow triggers against the actual source and package manifest.

- [ ] **Step 2: Verify the relevant mismatch**

Compare each documented export and command with its source declaration; record any mismatch before updating the documents.

- [ ] **Step 3: Implement the minimum documentation**

Document module responsibilities, task-planning flow, approval boundary, local commands, staging-repository limitation, and the next integration milestones.

- [ ] **Step 4: Verify documentation consistency**

Run: `npm run check && npm test && npm run build`  
Expected: all code checks pass and documented names match the source.

- [ ] **Step 5: Run the affected integration check**

Inspect the GitHub Actions run for the commit. If no run is available, mark CI as pending rather than passed.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add docs/ARCHITECTURE.md docs/PROJECT_STATUS.md docs/VERIFICATION_PHASE_1.md
git commit -m "docs: record Phase 1 architecture and verification"
```

## Unresolved product decisions

- Dedicated repository creation and migration from the current staging repository.
- Dashboard authentication provider and role model.
- Agent model/provider and cost controls.
- Neon database schema/migration tool and deployment environment.
- Stripe product catalog and the exact human approval workflow for live financial actions.
- Portfolio tenant isolation and whether products share customer accounts.
