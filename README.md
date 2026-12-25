# VENTURE OS

VENTURE OS is an approval-aware operating kernel for building and coordinating a portfolio of independent digital businesses.

## Current milestone

Phase 1 provides the seven-role specialist registry and approval-aware task planner. Phase 2 adds PostgreSQL persistence for businesses, projects, tasks, approval requests, and audit events. Phase 3 adds a read-only local dashboard and overview API.

The system plans and records work; it does not automatically execute external actions, process payments, send customer messages, modify production systems, or run database migrations at startup.

## Repository map

- `docs/specs/VENTURE_OS_SPEC.md` — approved product and Phase 1 specification.
- `docs/specs/PHASE_2_PERSISTENCE.md` — persistence and approval specification.
- `docs/plans/2026-12-25-venture-os-phase-1.md` — Phase 1 implementation plan.
- `docs/plans/2026-12-25-venture-os-phase-2.md` — Phase 2 implementation plan.
- `docs/ARCHITECTURE.md` — Phase 1 module boundaries and task flow.
- `docs/DATABASE.md` — Neon/PostgreSQL environment and migration setup.
- `docs/DASHBOARD.md` — dashboard routes, security, and local setup.
- `docs/VERIFICATION_PHASE_3.md` — GitHub Actions verification evidence.
- `src/agents/` — seven specialist role definitions.
- `src/core/` — approval-aware task planning.
- `src/db/` — PostgreSQL pool configuration.
- `src/repositories/` — portfolio and task persistence.
- `src/services/` — approval lifecycle.
- `src/dashboard/` — read-only dashboard HTTP API.
- `src/server.js` — local HTTP server entrypoint.
- `public/` — responsive dashboard interface.
- `migrations/` — versioned SQL schema.
- `test/` — automated tests.
- `scripts/` — syntax check, build, and explicit migration runner.
- `.github/workflows/ci.yml` — CI pipeline.

## Requirements and local commands

Requires Node.js 22 or newer.

```bash
npm install
npm test
npm run check
npm run build
npm run start
```

Open `http://127.0.0.1:3000`. Set `DATABASE_URL` in the server environment to enable live PostgreSQL portfolio counts. Database migrations are separate and require secure configuration:

```bash
npm run migrate
```

Do not run migrations against production until the target database and backup/restore path have been reviewed and the change is explicitly approved. See [Database Setup](docs/DATABASE.md).

## Safety

- Internal tasks may be planned as ready.
- External, financial, production, and destructive tasks remain pending human approval.
- Approval decisions and task changes are recorded transactionally.
- Audit events are protected against UPDATE and DELETE by a database trigger.
- The dashboard is read-only and binds to localhost by default.
- Secrets belong in secure runtime configuration, never in source control.
- No live Neon connection or production migration is claimed.
- The dashboard is not authenticated and must not be exposed publicly.

## Repository staging note

The connected GitHub integration currently does not expose repository creation. Work is staged in `petrokempe-code/Ventor_OS` on feature branches. A dedicated `venture-os` repository remains a later repository-administration step.
