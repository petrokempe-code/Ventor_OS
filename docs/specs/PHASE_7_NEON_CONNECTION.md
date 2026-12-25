# Phase 7 — Secure Neon connection preparation

## Purpose

Prepare a manually triggered, read-only Neon connectivity check without placing credentials in source control or running schema changes.

## GitHub secret

Create a repository Actions secret named `NEON_APP_DATABASE_URL` containing a **newly rotated, least-privilege application-role** PostgreSQL connection string. Use the pooled Neon endpoint if that is the intended runtime endpoint. Require TLS (`sslmode=require` or stronger).

Do not use the Neon owner credential for routine application access. Do not paste credentials into issues, pull requests, commits, logs, or ChatGPT messages. The previously shared credential must be rotated before use.

## Manual verification

1. Open the repository Settings → Secrets and variables → Actions.
2. Add `NEON_APP_DATABASE_URL` as a repository secret.
3. Open Actions → Neon connectivity check → Run workflow.
4. Select this feature branch and run the workflow.
5. The workflow performs only `SELECT 1 AS venture_os_connection_check`, logs no connection URL or database error details, and closes the pool.

The workflow has no migration step and no write permissions to repository contents.

## Migration boundary

The existing `npm run migrate` command applies `migrations/001_initial_schema.sql` and writes the migration ledger. It is intentionally not called by this workflow. Before any migration, review the target database, role grants, backup/restore procedure, and SQL diff; then request explicit authorization for that specific migration.

## Current status

- [x] Add a reusable read-only connectivity probe.
- [x] Unit-test the probe and its failure cases.
- [x] Add a manually triggered GitHub Actions workflow using a repository secret.
- [ ] Add/rotate the Neon application-role secret in GitHub.
- [ ] Run the manual connectivity workflow and record its result.
- [ ] Review schema migration and least-privilege grants separately.
- [ ] Obtain explicit approval before applying migration 001.
