# VENTURE OS — Phase 2 Persistence Specification

**Status:** Implementation authorized by continuation of the approved Phase 1 plan  
**Architecture:** PostgreSQL persistence with explicit transaction boundaries and an append-only application audit trail  
**Database target:** Neon PostgreSQL  
**Runtime:** Node.js 22+, ES modules, `pg`

## Objective

Persist the portfolio's businesses, projects, tasks, approval requests, and audit events. The database layer must preserve Phase 1's fail-closed approval policy.

## Data model

- `businesses`: independent portfolio products or ventures.
- `projects`: workspaces belonging to a business.
- `tasks`: work items routed to one of the seven registered agents.
- `approval_requests`: durable approval requests and their decisions.
- `audit_events`: append-only event records for task creation and approval lifecycle changes.

All primary identifiers are UUIDs except the audit event's generated bigint sequence. Timestamps are stored in UTC using PostgreSQL `timestamptz`.

## Invariants

1. A task may only use one of the seven registered agent IDs.
2. Action classes are limited to `internal`, `external`, `financial`, `production`, and `destructive`.
3. New internal tasks are `ready`; all gated task classes are `pending_approval`.
4. Only gated tasks may receive approval requests.
5. At most one approval request per task may be pending at a time.
6. Only a pending approval request can be decided.
7. Approval decisions update the approval request, task status, and audit event within one database transaction.
8. Task creation and its audit event are committed atomically.
9. SQL values are parameterized. No credentials are logged or committed.
10. Planning and persistence do not themselves execute the task's external action.

## Database connection

The runtime reads `DATABASE_URL` from the process environment. No connection string, password, or token is stored in the repository. Neon connection strings must use TLS. Database migrations are an explicit command and are not run automatically during application startup.

## Phase 2 scope

- Initial SQL migration and migration ledger.
- PostgreSQL pool factory.
- Transactional task repository.
- Transactional approval request/decision service.
- Unit tests using a fake PostgreSQL client.
- GitHub Actions dependency installation and verification.
- Documentation for local setup and migration execution.

## Explicit non-goals

- No live connection to the user's Neon project until authenticated runtime configuration is supplied.
- No production migration is run from this session.
- No authentication provider, tenant isolation policies/RLS, dashboard, live agent execution, or Stripe operations are introduced in this phase.
- No automatic task execution after approval. Approval records are persisted only.

## Acceptance criteria

- The migration creates the five tables, indexes, constraints, and pending-approval uniqueness rule.
- The migration runner uses a transaction and a migration ledger.
- Task creation stores the Phase 1 policy-derived status and audit event atomically.
- Approval requests can only be created for tasks awaiting approval.
- Approval decisions only affect pending requests and update the task and audit log atomically.
- Repository tests cover commit, rollback, invalid transitions, and parameterized SQL use.
- Tests, syntax checks, and build pass in CI.
- Database connection and migration remain unexecuted until a secure `DATABASE_URL` is configured.
