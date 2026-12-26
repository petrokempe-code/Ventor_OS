# VENTURE OS Phase 2 — Persistence Implementation Plan

**Goal:** Add a safe PostgreSQL persistence layer for portfolio businesses, projects, tasks, approvals, and audit events.

**Architecture:** Neon-compatible PostgreSQL via the `pg` package. SQL migration files define the schema. A migration ledger prevents reapplying a version. Portfolio, task, and approval services use explicit database transactions. Tests inject a fake pool/client and do not require real credentials or a live database.

**Constraints:** No secrets in Git; no production migration; no external action execution; no unreviewed deployment. Keep Phase 1 APIs and approval policy compatible.

## Task 1 — Database schema and connection configuration

Files:
- Create `migrations/001_initial_schema.sql`
- Create `src/db/pool.js`
- Create `.env.example`
- Modify `package.json`

- [x] Add tables: businesses, projects, tasks, approval_requests, audit_events.
- [x] Add foreign keys, checks, timestamps, indexes, and one pending approval per task.
- [x] Add a PostgreSQL pool factory requiring `DATABASE_URL`, validating PostgreSQL URL and TLS.
- [x] Add `pg` as a runtime dependency.
- [x] Add tests for missing and malformed database configuration.

## Task 2 — Transactional portfolio and task persistence

Files:
- Create `src/repositories/portfolio-repository.js`
- Create `src/repositories/task-repository.js`
- Create `test/portfolio-repository.test.js`
- Create `test/task-repository.test.js`

- [x] Implement business and project creation/listing with audit events.
- [x] Implement task creation using Phase 1 `planTask`.
- [x] Require actor identity for writes.
- [x] Commit records and their audit events atomically.
- [x] Test successful commit, rollback, and parameterized values.

## Task 3 — Durable approval lifecycle

Files:
- Create `src/services/approval-service.js`
- Create `test/approval-service.test.js`

- [x] Implement approval requests only for tasks in `pending_approval`.
- [x] Prevent multiple pending approval requests for the same task.
- [x] Decide only pending requests; accept only approved/rejected decisions.
- [x] Update approval, task status, and audit event atomically.
- [x] Test invalid states and decision persistence.

## Task 4 — Migration runner and CI

Files:
- Create `scripts/migrate.mjs`
- Create `test/schema.test.js`
- Modify `package.json`
- Modify `.github/workflows/ci.yml`

- [x] Add migration ledger and transactional migration runner with advisory lock.
- [x] Add explicit `npm run migrate`; it requires `DATABASE_URL` and is never part of build or test.
- [x] Update CI to install dependencies and run tests, syntax check, and build.
- [x] Keep CI free of database credentials and migrations.

## Task 5 — Documentation and verification

Files:
- Create `docs/DATABASE.md`
- Create `docs/VERIFICATION_PHASE_2.md`
- Modify `docs/PROJECT_STATUS.md`

- [x] Document secure Neon environment setup and explicit migration command.
- [x] Record test, syntax, and build evidence separately from database connectivity.
- [ ] Verify GitHub-hosted CI with the real `pg` package.
- [ ] Configure Neon securely and obtain explicit approval before applying a live migration.

## Remaining decisions

- Authentication provider and user/role model.
- Tenant isolation and PostgreSQL row-level security policies.
- Deployment environment and secret manager.
- Dedicated `venture-os` repository creation/migration.
