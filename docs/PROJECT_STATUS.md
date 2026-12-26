# VENTURE OS — Project Status

## Current objective

Build an approval-aware operating system for coordinating a portfolio of independent digital businesses.

## Current milestone

Phase 7 database safety and runtime readiness integrated on `main`; live Neon verification remains pending.

## Phase 1 — Implemented

- [x] Seven specialist agent registry and deterministic task planner.
- [x] Approval classification for external, financial, production, and destructive actions.

## Phase 2 — Persistence foundation implemented

- [x] PostgreSQL schema for businesses, projects, tasks, approval requests, and audit events.
- [x] TLS-verified PostgreSQL pool configuration using `DATABASE_URL`.
- [x] Transactional business/project/task repositories.
- [x] Approval service with transactional decisions and audit events.
- [x] Explicit migration runner with ledger and advisory lock.
- [ ] Live Neon connection and migration verification.

## Phase 3 — Dashboard implemented and CI-verified

- [x] Local Node.js HTTP server and read-only dashboard API.
- [x] Responsive portfolio overview and seven-agent registry.
- [x] Localhost default binding and restrictive security headers.
- [x] GitHub Actions run #61 passed: 32 tests, syntax check for 21 files, and build.

## Phase 4 — Authentication implemented and CI-verified

- [x] Required dashboard credentials at application startup.
- [x] Owner login/logout and expiring in-memory sessions.
- [x] HttpOnly, SameSite=Strict cookies; Secure in production mode.
- [x] Authenticated health and overview APIs.
- [x] Login body limit and cross-origin Origin validation.
- [x] GitHub Actions run #80 passed: 38 tests, syntax check for 23 files, and build.
- [ ] Rate limiting, MFA, persistent sessions, multi-user RBAC, and tenant isolation.

## Phase 5 — Neon connectivity diagnostics in progress

- [x] Dedicated `SELECT 1` database reachability probe in authenticated `GET /api/health`.
- [x] Distinguish database configured from database reachable.
- [x] Generic database outage response; connection details and credentials are not returned.
- [x] Dashboard labels database as connected only after a successful probe.
- [x] Tests cover no configuration, successful probe, and failed probe without secret leakage.
- [x] Authenticated read-only `/api/data` endpoint returns bounded business, project, task, and pending-approval records.
- [x] Dashboard renders real portfolio records with safe `textContent` rendering; no example records are fabricated.
- [x] Data endpoint tests cover authentication, empty unconfigured state, bounded results, and generic failure handling.
- [x] GitHub Actions run #51754662019 and #51754672476 passed: 40 tests, syntax check for 23 files, and build.
- [ ] Live Neon connection test using a rotated, least-privilege secret.
- [ ] Review and explicit execution of the initial migration.

## Verification state

- Phase 3 evidence: `docs/VERIFICATION_PHASE_3.md`.
- Phase 4 evidence: `docs/VERIFICATION_PHASE_4.md`.
- Phase 5 evidence: `docs/VERIFICATION_PHASE_5.md` (including read-only data API and dashboard lists).
- No live Neon connection, migration, or public deployment has been performed.

## Security boundary

- Keep the dashboard on localhost until the security backlog is addressed.
- Keep `DATABASE_URL` in an untracked local `.env` or secret manager only.
- Rotate any database credential previously exposed outside a secret manager.
- Prefer a dedicated least-privilege application role; never use the Neon owner role for routine application access.
- Do not apply migrations automatically at startup or in CI.
- Production requires HTTPS, rate limiting, MFA, deployment controls, and security review.

## Next actions

1. Verify Phase 5 with GitHub Actions.
2. Configure a rotated, least-privilege Neon secret outside source control and verify live read-only connectivity.
3. Review the migration and backup/restore path before explicitly applying it.
4. Add tenant-aware business, project, task, and approval workflows.
5. Complete browser-level and deployment security verification.


## Phase 6 — Management workflows integrated into main

- [x] Documented the management API contract in `docs/specs/PHASE_6_MANAGEMENT_WORKFLOWS.md`.
- [x] Added authenticated owner identity accessor; actor identity is derived server-side.
- [x] Added protected POST endpoints for businesses, projects, tasks, and approval decisions.
- [x] Enforced same-origin requests, JSON content type, request body limit, validation, and generic persistence errors.
- [x] Added owner dashboard forms for business, project, and task creation.
- [x] Added separate approval/rejection controls for each pending approval record.
- [x] Five action classes are distinguished: internal, external, financial, production, destructive. The four protected classes remain pending approval; internal tasks may be ready.
- [x] Protected task creation now creates its approval request and audit events in the same database transaction.
- [x] Approval decisions update records only; response explicitly reports `executionStarted: false`.
- [x] Added route authorization and transactional approval tests. The initial expected 401-vs-405 red test was observed.
- [x] GitHub Actions run #51756013659 passed: 47 tests, syntax check for 23 JavaScript files, build.
- [x] GitHub Actions run #51756026114 passed after dashboard styling changes.
- [x] Latest GitHub Actions run #51756179681 passed: 52 tests, 0 failures, syntax check for 23 JavaScript files, build.
- [x] Correct dashboard release labels to Phase 6 and add a regression test; GitHub Actions run #51756670246 passed: 53 tests, 0 failures, syntax check for 23 JavaScript files, build.
- [ ] Add end-to-end browser verification for form submission and approval decisions.
- [ ] Complete live Neon connectivity and migration verification separately before using persistent workflows.

**Integration record:** Phase 6 was merged into the Phase 5 feature branch through PR #2; the combined Phase 5/6 work was then merged into `main` through PR #1 on 2026-12-26. No live Neon database has been connected; no migration has been run; no external message, payment, purchase, deployment, destructive operation, or automatic task execution has been performed.


## Phase 7 — Secure Neon connection preparation

- [x] Added reusable read-only PostgreSQL connectivity probe using only `SELECT 1`.
- [x] Added unit tests for successful probe, invalid pool, unexpected result, and connection failure.
- [x] Added `npm run`-independent command `node scripts/check-db-connection.mjs`; errors are intentionally generic and never print connection details.
- [x] Added manual GitHub Actions workflow `.github/workflows/neon-connectivity.yml`, using repository secret `NEON_APP_DATABASE_URL` and read-only contents permission.
- [x] Documented secret rotation, least-privilege role, manual workflow steps, and migration boundary in `docs/specs/PHASE_7_NEON_CONNECTION.md`.
- [x] GitHub Actions run #51757088807 passed: 57 tests, 0 failures; syntax check for 26 JavaScript files; build succeeded.
- [ ] Add/rotate the Neon application-role secret in GitHub.
- [ ] Run the manual connectivity workflow against Neon.
- [ ] Review schema migration and role grants; backup/restore plan still required.
- [ ] Obtain explicit authorization before applying migration 001.

**Phase 7 operational boundary:** No secret has been created or read by the agent. No live database connection or migration has been run. The new workflow executes only a read-only `SELECT 1` check when manually dispatched.

## Phase 8 — Migration and privilege readiness review

- [x] Statically reviewed `migrations/001_initial_schema.sql`, `scripts/migrate.mjs`, and `src/db/pool.js`.
- [x] Documented separation of migration-owner and runtime roles, required schema privileges, audit-trigger limitations, migration-ledger drift checks, and pre-migration safeguards in `docs/specs/PHASE_8_MIGRATION_READINESS_REVIEW.md`.
- [ ] Rotate and configure the GitHub Actions secret `NEON_APP_DATABASE_URL`.
- [ ] Run the read-only connectivity workflow.
- [ ] Verify actual Neon PostgreSQL version, schema ownership, grants, backup/restore point, and migration-ledger state.
- [ ] Obtain explicit authorization for migration 001 against the named target.

**Phase 8 boundary:** Static source review only. No database connection, SQL execution, role creation, grant, migration, or deployment was performed.


## Phase 7 — Database safety and runtime readiness integrated on main

- [x] Validate NODE_ENV, HOST, PORT, and configured PostgreSQL URL before server startup.
- [x] Require DATABASE_URL in production and enable Secure session cookies.
- [x] Keep the default server bind on 127.0.0.1.
- [x] Make the default migration command a dry run that exits before opening a database connection.
- [x] Require explicit --apply before migration code can connect and write.
- [x] Reject unknown and contradictory migration flags.
- [x] Add npm run db:verify for a read-only database identity query with sanitized output.
- [x] Add tests for runtime configuration, migration mode, and database verification.
- [x] Document operator and secret-handling requirements in docs/specs/PHASE_7_DATABASE_SAFETY.md.
- [ ] Configure a rotated least-privilege Neon secret in a secure runtime secret store.
- [ ] Perform a separately authorized read-only live connectivity check.
- [ ] Review backup/restore and migration SQL before any separately authorized schema migration.

**Phase 7 operational boundary:** No Neon credential was added to source control or GitHub Actions. No live database connection or migration was attempted. The default migration command is non-mutating; --apply is a database write and requires separate target-specific approval. No production deployment or external business action was performed.


## Phase 9 — Login abuse protection

- [x] Added bounded in-memory sliding-window rate limiting for failed owner login attempts.
- [x] Default threshold is five failures per client address in fifteen minutes.
- [x] Return HTTP 429 with `Retry-After` after the threshold; successful login resets the counter.
- [x] Ignore client-supplied forwarding headers; use the TCP peer address as the rate-limit key.
- [x] Bound tracked client keys and add deterministic unit and endpoint tests.
- [x] Documented reverse-proxy and multi-instance limitations in `docs/specs/PHASE_9_LOGIN_RATE_LIMITING.md`.
- [ ] Verify CI on the Phase 9 pull request.
- [ ] Plan shared rate limiting, MFA, persistent sessions, and multi-user RBAC before any public deployment.

**Phase 9 operational boundary:** The limiter is process-local and suitable only as a single-instance baseline. It does not make public deployment safe by itself. No deployment, database operation, credential change, or external action was performed.
