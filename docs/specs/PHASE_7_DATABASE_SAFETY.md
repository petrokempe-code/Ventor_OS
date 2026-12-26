# Phase 7 — Database Safety and Runtime Readiness

## Objective

Prepare VENTURE OS for a real PostgreSQL/Neon connection without exposing credentials or allowing an accidental schema change.

## Implemented

- Runtime environment is validated before the HTTP server starts.
- Production mode requires `DATABASE_URL`; configured URLs must pass the existing PostgreSQL/TLS validation.
- `PORT` must be an integer from 1 through 65535.
- `NODE_ENV` is restricted to development, test, or production.
- Production mode enables Secure session cookies; the default bind remains localhost.
- Migration execution is now opt-in. `npm run migrate` performs a dry run and exits before opening a database connection.
- A schema change requires the explicit command `npm run migrate -- --apply`.
- Unknown or contradictory migration flags are rejected.
- Unit tests cover runtime configuration and migration-mode selection.
- Added `npm run db:verify` for a read-only database identity query; it reports database, role, schema, and server version without printing connection credentials.
- Database verification failures return a generic diagnostic and non-zero exit status.

## Operator commands

Read-only connectivity check after setting a rotated least-privilege `DATABASE_URL` in an untracked local `.env` file:

```bash
npm run db:verify
```

This command does not create schema objects or modify data. CI uses fake-pool tests and does not require production credentials.

Local non-mutating check:

```bash
npm run migrate
```

Only after reviewing `migrations/001_initial_schema.sql`, confirming a backup/restore path, and authorizing the exact target database:

```bash
npm run migrate -- --apply
```

The apply command is a database write. Do not run it against production without an explicit, target-specific approval.

## Secret handling

1. Rotate any Neon credential previously pasted into a chat or otherwise exposed.
2. Create a dedicated least-privilege application role; do not use the Neon owner role for normal application traffic.
3. Store the new connection string in the deployment platform's secret manager or an untracked local `.env` file.
4. Never commit `.env`, print the connection string in logs, or paste it into source files, issues, or pull requests.
5. The existing `.gitignore` excludes `.env` and `.env.*`; `.env.example` contains placeholders only.

No database secret is required by the current CI workflow. Do not add a production database credential to CI merely to run unit tests.

## Not performed

- No live Neon connection was attempted.
- No migration was executed.
- No public deployment was created.
- No production secret was created or changed.

## Acceptance criteria

- Invalid runtime configuration fails before the server listens.
- Production cannot start without a TLS-enabled PostgreSQL URL.
- Default migration command is guaranteed non-mutating and does not open a DB connection.
- Only `--apply` enters the migration transaction.
- CI tests, syntax checks, and build pass.
