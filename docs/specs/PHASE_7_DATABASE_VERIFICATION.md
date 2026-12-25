# Phase 7 — Read-only Database Verification

## Goal

Provide a repeatable, read-only command that confirms a PostgreSQL connection and reports non-secret connection identity metadata before any schema migration is considered.

## Command

Run locally after configuring a rotated, least-privilege application role in an untracked `.env` file:

```bash
npm run db:verify
```

The command loads `.env` through Node.js `--env-file-if-exists`, opens the existing TLS-verified PostgreSQL pool, and executes only:

```sql
SELECT
  current_database() AS database,
  current_user AS role,
  current_schema() AS schema,
  current_setting('server_version') AS server_version;
```

On success it prints the database name, database role, schema, and server version. It never prints the connection URL, password, host, or driver error.

On missing or invalid configuration, unreachable database, or query failure, it prints a generic diagnostic and exits with status 1. It does not retry, mutate data, create objects, or run migrations.

## Security requirements

1. Rotate any database credential previously pasted into chat or otherwise exposed.
2. Create a dedicated least-privilege application role; do not use the Neon owner role for routine application traffic.
3. Store the new connection string in a local untracked `.env` file or a managed secret store. Never commit it, put it in source code, or paste it into chat.
4. Keep `sslmode=require` or stronger. The pool verifies TLS certificates.
5. Keep the dashboard bound to localhost until the separate production security work is completed.
6. Do not configure `npm run migrate` as an automatic startup or CI step.

## Implementation

- `src/db/verify.js`: reusable read-only `verifyDatabase(pool)` function.
- `scripts/verify-db.mjs`: command-line adapter; sanitized output and exit status.
- `package.json`: `db:verify` script.
- `test/db-verification.test.js`: query contract, missing pool, and sanitized failures.

## Verification

The CI suite must prove:
- the verifier issues one identity-only SELECT;
- it returns the four expected metadata fields;
- an absent pool is rejected before a query;
- driver error text, hostnames, and password-like values are not surfaced.

A CI fake-pool test does not establish hosted Neon reachability. Live verification requires the user to configure a newly rotated secret in their own environment and run `npm run db:verify`.

## Explicitly out of scope

- Applying `migrations/001_initial_schema.sql`.
- Creating or altering database objects.
- Writing business, project, task, approval, or audit data.
- Enabling public access or deploying the dashboard.

Migration review, backup/restore review, and explicit migration execution remain separate gates.
