# VENTURE OS

VENTURE OS is an approval-aware operating kernel for building and coordinating a portfolio of independent digital businesses.

## Current milestone

- Phase 1: seven specialist roles and approval-aware task planning.
- Phase 2: PostgreSQL schema, repositories, approvals, and audit trail.
- Phase 3: read-only portfolio dashboard and overview API.
- Phase 4: owner authentication, expiring sessions, and protected dashboard APIs.

The system plans and records work; it does not automatically execute external actions, process payments, send customer messages, modify production systems, or run database migrations at startup.

## Repository map

- `docs/specs/VENTURE_OS_SPEC.md` — approved product and Phase 1 specification.
- `docs/specs/PHASE_2_PERSISTENCE.md` — persistence and approval specification.
- `docs/plans/2026-12-25-venture-os-phase-1.md` — Phase 1 implementation plan.
- `docs/plans/2026-12-25-venture-os-phase-2.md` — Phase 2 implementation plan.
- `docs/ARCHITECTURE.md` — module boundaries and task flow.
- `docs/DATABASE.md` — Neon/PostgreSQL environment and migration setup.
- `docs/DASHBOARD.md` — dashboard routes, authentication, and local setup.
- `docs/VERIFICATION_PHASE_3.md` — Phase 3 CI evidence.
- `docs/VERIFICATION_PHASE_4.md` — Phase 4 authentication CI evidence.
- `src/auth/` — dashboard session manager.
- `src/agents/` — seven specialist role definitions.
- `src/core/` — approval-aware task planning.
- `src/db/` — PostgreSQL pool configuration.
- `src/repositories/` — portfolio and task persistence.
- `src/services/` — approval lifecycle.
- `src/dashboard/` — dashboard HTTP API.
- `src/server.js` — server entrypoint.
- `public/` — responsive dashboard and login interface.
- `migrations/` — versioned SQL schema.
- `test/` — automated tests.
- `scripts/` — syntax check, build, and explicit migration runner.
- `.github/workflows/ci.yml` — CI pipeline.

## Local setup

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env
```

Edit `.env` and set a unique `DASHBOARD_USERNAME`, a random `DASHBOARD_PASSWORD` with at least 12 characters, and a unique `AFFILIATE_IMPORT_SIGNING_SECRET` with at least 32 random bytes. Generate the signing secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Keep this file private; it is ignored by Git. Never reuse database or dashboard credentials as the signing secret.

```bash
npm test
npm run check
npm run build
npm run start
```

Open `http://127.0.0.1:3000` and sign in. The dashboard can run without a database; in that case, portfolio counts remain unavailable.

To connect Neon, set `DATABASE_URL` to a rotated, least-privilege TLS-enabled connection string. Before applying schema changes, verify the target database and backup/restore path. The migration runner defaults to a dry run and does not open a database connection:

```bash
# List migrations only; no database changes
npm run migrate

# Apply only after reviewing the SQL, confirming a backup, and authorizing the target
npm run migrate -- --apply

# Verify the resulting database state
npm run db:verify
```

Do not run `--apply` against production without an explicit review and authorization. See [Database Setup](docs/DATABASE.md) and the [Affiliate Release Runbook](docs/ops/AFFILIATE_RELEASE_RUNBOOK.md).

## Safety

- Internal tasks may be planned as ready.
- External, financial, production, and destructive tasks remain pending human approval.
- Approval decisions and task changes are recorded transactionally.
- Audit events are protected against UPDATE, DELETE, and TRUNCATE by database triggers.
- Affiliate conversion imports use a signed five-minute preview bound to the authenticated owner. A separate explicit confirmation is required to commit.
- Preview IDs are unique in the database, preventing replay of a committed preview. Configure `AFFILIATE_IMPORT_SIGNING_SECRET` before enabling commits.
- Dashboard data APIs require an authenticated session.
- Session cookies are HttpOnly and SameSite=Strict; Secure is enabled in production.
- The dashboard binds to localhost by default.
- Secrets belong in secure runtime configuration, never in source control.
- No live Neon connection, production migration, or public deployment is claimed.
- The current login is a single-owner access gate, not multi-user RBAC. Do not expose it publicly before further security hardening.

## Repository staging note

The connected GitHub integration currently does not expose repository creation. Work is staged in `petrokempe-code/Ventor_OS` on feature branches. A dedicated `venture-os` repository remains a later repository-administration step.
