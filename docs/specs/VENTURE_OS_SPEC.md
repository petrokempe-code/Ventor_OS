# VENTURE OS — Approved Technical Specification

**Status:** Approved for Phase 1 implementation  
**Date:** 2026-12-25  
**Architecture:** Hybrid orchestration — one central orchestrator with seven bounded specialist agents.

## 1. Product objective

VENTURE OS is an internal operating system for designing, building, operating, and measuring a portfolio of independent digital businesses. It provides one control plane, shared infrastructure, and independently replaceable business modules. It does not promise revenue or unattended profitability.

## 2. Initial operating model

The central orchestrator receives a goal, decomposes it into tasks, assigns each task to a specialist, records its state, and aggregates evidence. Specialists return structured proposals and results; they do not bypass the orchestrator's policy boundary.

### Seven specialist roles

| ID | Agent | Responsibility |
|---|---|---|
| project-manager | Project Manager | Objectives, milestones, task ownership, dependencies |
| developer | Development Agent | Code changes, integrations, technical documentation |
| marketing | Marketing Agent | Market research, positioning, content and campaign proposals |
| sales | Sales Agent | Offer design, lead workflows, pipeline and customer communications drafts |
| finance | Finance Agent | Budgets, unit economics, cash-flow and KPI reporting |
| quality | Quality Agent | Test plans, verification, risk and release gates |
| automation | Automation Agent | Repeatable workflows, schedules and operational reporting |

Agents are logical modules in Phase 1, not seven independently deployed autonomous services.

## 3. Shared platform

- **Application:** Next.js dashboard, introduced after the backend contracts stabilize.
- **Runtime:** Node.js 22+; Phase 1 uses dependency-light JavaScript ES modules.
- **Persistence:** PostgreSQL via Neon; credentials supplied only through environment variables such as DATABASE_URL.
- **Source control and CI:** GitHub and GitHub Actions.
- **Payments:** Stripe integration behind an explicit financial-action approval boundary; no live payment operations in Phase 1.
- **Interfaces:** versioned internal service contracts first; external REST endpoints added with the dashboard.
- **Observability:** structured task events, audit trail, health and verification records.

## 4. Phase 1 scope

Phase 1 establishes the safe execution kernel:
1. A canonical registry for the seven specialist roles.
2. A deterministic task-planning function that resolves an agent and classifies approval requirements.
3. Automated unit tests for registry integrity, valid routing, unknown agents, and approval-gated actions.
4. Node.js scripts for tests, syntax checks, and build output.
5. GitHub Actions CI for the same checks.
6. Durable specification, implementation plan, status, and verification records.

### Phase 1 non-goals

- No live agent model calls or autonomous external tools.
- No production dashboard or public API.
- No live Stripe transactions, customer messaging, deployment, or production database changes.
- No database credentials or API keys in the repository.
- No claims of revenue generation, production readiness, or completed deployment.

## 5. Task and approval contract

A planned task contains:
- `id`: stable task identifier supplied by the caller
- `title`: human-readable task title
- `agentId`: one of the seven registry identifiers
- `actionClass`: one of `internal`, `external`, `financial`, `production`, or `destructive`
- `approvalRequired`: true for external, financial, production, and destructive actions
- `status`: `ready` for internal work, otherwise `pending_approval`

Planning is not execution. Phase 1 must never perform the described action. Unknown agent IDs and unknown action classes fail closed with a descriptive error.

## 6. Security and governance

- Default to least privilege and internal-only actions.
- Require explicit human approval before externally visible, financial, production, or destructive operations.
- Keep secrets in GitHub Actions secrets or runtime secret storage; commit placeholders only.
- Treat repository contents, model outputs, and external data as untrusted input.
- Record decisions, approvals, task transitions, and verification evidence.
- Production releases and irreversible actions remain outside Phase 1.

## 7. Portfolio model

Each business is an independent product/workspace with its own goals, customer segment, offers, metrics, and operating state. Shared services (identity, orchestration, audit, integrations, and reporting) are reused. The initial implementation provides the common kernel before creating business-specific modules.

## 8. Acceptance criteria

Phase 1 is accepted when:
- All seven agent roles are registered exactly once with stable IDs.
- The planner resolves valid agents and returns the documented task shape.
- Internal tasks are marked ready and all gated action classes are marked pending_approval.
- Unknown agent IDs and action classes throw deterministic errors.
- Automated tests, syntax checks, and build run successfully in GitHub Actions.
- No secrets or live external-action capability are introduced.
- Project status and verification records reflect actual evidence.

## 9. Risks and open decisions

- The connected GitHub integration currently exposes repository file and branch operations but not repository creation. This work is staged in the existing `petrokempe-code/Ventor_OS` repository on a dedicated branch; a separate `venture-os` repository remains a later repository-administration step.
- Neon and Stripe runtime credentials and exact account configuration must be supplied through secure environment configuration before those integrations are implemented.
- Agent model/provider selection, dashboard authentication, tenant isolation, and deployment target are intentionally deferred until their respective phases.
