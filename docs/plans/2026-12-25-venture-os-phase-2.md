# VENTURE OS Phase 2 — Persistence Implementation Plan

**Goal:** Add a safe PostgreSQL persistence layer for portfolio businesses, projects, tasks, approvals, and audit events.

**Architecture:** Neon-compatible PostgreSQL via the `pg` package. SQL migration files define the schema. A migration ledger prevents reapplying a version. Task and approval services use explicit database transactions. Tests inject a fake pool/client and do not require real credentials or a live database.

**Constraints:** No secrets in GitHub; no production migration; no external action execution; no unreviewed deployment. Keep Phase 1 APIs and approval policy compatible.

## Task 1 — Database schema and connection configuration

Files:
- Create `migrations/001_initial_schema.sql`
- Create `src/db/pool.js`
- Create `.env.example`
- Modify `package.json`

- [ ] Add tables: businesses, projects, tasks, approval_requests, audit_events.
- [ ] Add foreign keys, checks, indexes, timestamps, and a partial unique index for one pending approval per task.
- [ ] Add a PostgreSQL pool factory that requires `DATABASE_URL`, validates PostgreSQL URL format, and never logs credentials.
- [ ] Add `pg` as a runtime dependency.
- [ ] Verify missing or malformed database configuration fails closed.

## Task 2 — Transactional task persistence

Files:
- Create `src/repositories/task-repository.js`
- Create `test/task-repository.test.js`

- [ ] Implement task creation using the Phase 1 `planTask` policy function.
- [ ] Require an actor identifier for the creator.
- [ ] Insert the task and `task.created` audit event in one transaction.
- [ ] Implement a bounded, parameterized task listing method.
- [ ] Test successful commit, rollback, and parameterized values.

## Task 3 — Durable approval lifecycle

Files:
- Create `src/services/approval-service.js`
- Create `test/approval-service.test.js`

- [ ] Implement approval requests only for tasks in `pending_approval`.
- [ ] Prevent multiple pending approval requests for the same task.
- [ ] Decide only pending requests; accept only approved/rejected decisions.
- [ ] Update approval, task status, and audit event atomically.
- [ ] Test invalid states, rollback, and decision persistence.

## Task 4 — Migration runner and CI

Files:
- Create `scripts/migrate.mjs`
- Create `test/migration.test.js`
- Modify `package.json`
- Modify `.github/workflows/ci.yml`

- [ ] Add migration ledger and transactional migration runner.
- [ ] Add `npm run migrate`; it must require explicit `DATABASE_URL` and is never part of build or test.
- [ ] Update CI to install dependencies and run tests, syntax check, and build.
- [ ] Ensure CI never receives a production database secret and never runs migrations.

## Task 5 — Documentation and verification

Files:
- Create `docs/DATABASE.md`
- Create `docs/VERIFICATION_PHASE_2.md`
- Modify `docs/PROJECT_STATUS.md`

- [ ] Document secure Neon environment setup, migration command, and rollback/backup precautions.
- [ ] Record actual local/CI test results separately from database connectivity.
- [ ] Leave live Neon connection and migration status pending until secure credentials and explicit production approval exist.
