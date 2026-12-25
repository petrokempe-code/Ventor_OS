# Phase 8 — Migration and privilege readiness review

## Scope

Static review of `migrations/001_initial_schema.sql`, `scripts/migrate.mjs`, and `src/db/pool.js`.
This document does not connect to Neon, execute SQL, create roles, or change database state.

## Findings

### 1. Separate migration ownership from runtime access

The initial migration creates tables, indexes, an identity sequence, a PL/pgSQL function, and a trigger. PostgreSQL objects are owned by the role that creates them.

Do not run this migration using the long-lived application runtime role. Use a dedicated migration/owner role for the one-time schema change, then grant the runtime role only the operations required by the application.

Recommended separation:

- **Migration role:** temporary, tightly controlled; can create/alter the required objects in the target schema.
- **Runtime role:** no schema ownership and no DDL; only the required DML on application tables.
- **Read-only operational role (optional):** limited SELECT access for diagnostics and reporting.

The exact role names and grants must be selected against the actual Neon project and schema before execution. No role or grant is created by this review.

### 2. Schema privileges required by migration 001

The migration creates `schema_migrations` and application objects in the connection's default schema (normally `public`). The migration role therefore needs permission to use that schema and create objects there. It also needs the ability to create the PL/pgSQL trigger function and associated trigger.

The migration does not explicitly create an extension. It uses `gen_random_uuid()`; verify the target PostgreSQL version supports this built-in function before applying the migration (PostgreSQL 13+).

### 3. Runtime privileges must be narrower

After objects are created and owned by the migration role, grant the runtime role only what the application requires:

- SELECT/INSERT/UPDATE on businesses, projects, and tasks, as supported by repository operations.
- SELECT/INSERT/UPDATE on approval_requests, as supported by approval workflows.
- INSERT and SELECT on audit_events only; do not grant UPDATE or DELETE.
- USAGE on the identity sequence used by audit_events if inserts rely on its generated identity.
- No CREATE privilege on the schema; no ownership; no trigger/function DDL privileges.

Confirm the actual repository query set before issuing grants. Do not copy this list as executable SQL without that check.

### 4. Audit immutability is not an authorization boundary by itself

The trigger rejects UPDATE and DELETE on audit_events, which protects against ordinary application statements. A table owner or sufficiently privileged database role can still alter or disable the trigger. Keeping the runtime role separate from the migration owner is therefore essential. Restrict owner credentials and audit their use.

### 5. Migration transaction and concurrency

The runner uses a transaction-scoped advisory lock, checks the migration ledger, executes the SQL, records the version, and commits. On failure it rolls back. The migration SQL also uses IF NOT EXISTS for tables/indexes and replaces the trigger function.

The ledger check prevents the same version from being applied twice by this runner. It is not a substitute for reviewing drift: if objects were manually created or changed without a matching ledger entry, the migration can encounter conflicts or preserve unexpected definitions. Inspect the target schema and ledger before applying.

### 6. Connection configuration

The pool requires a PostgreSQL URL with `sslmode=require` or stronger and configures certificate verification. Keep the connection string in the GitHub Actions secret store or deployment secret manager only. Never print it or include it in source control.

## Required pre-migration checklist

- [ ] Rotate the previously exposed Neon credential.
- [ ] Confirm the target Neon project, branch, database, and schema.
- [ ] Confirm PostgreSQL version is 13 or newer.
- [ ] Create/use a dedicated migration owner role through Neon’s secure console or approved secret workflow.
- [ ] Verify runtime role is not the object owner and has no schema CREATE privilege.
- [ ] Review the live schema and `schema_migrations` ledger for drift.
- [ ] Confirm a current backup/restore point and recovery procedure.
- [ ] Review the exact SQL and grants against the target database.
- [ ] Run the read-only connectivity workflow first.
- [ ] Obtain explicit approval for migration 001 against the named target before execution.

## Current status

- [x] Static review of migration SQL, runner, and pool configuration.
- [x] Document role separation and migration prerequisites.
- [ ] Add/rotate the GitHub Actions secret `NEON_APP_DATABASE_URL`.
- [ ] Run the read-only Neon connectivity workflow.
- [ ] Verify target schema, PostgreSQL version, ownership, and privileges.
- [ ] Obtain separate explicit authorization before applying migration 001.

## Explicit non-actions

No Neon connection was attempted. No database credentials were read. No SQL, role, grant, migration, or schema change was executed. No production deployment was performed.
