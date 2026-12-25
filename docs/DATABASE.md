# VENTURE OS Database Setup

## Runtime

VENTURE OS uses PostgreSQL through the Node.js `pg` driver. Neon is the target hosted PostgreSQL service.

## Configure the connection

Set `DATABASE_URL` in the runtime environment or a local, untracked `.env` file. The value must be a PostgreSQL connection URL. Use the Neon-provided TLS-enabled connection string.

- Never commit `.env`.
- Never paste credentials into source files, issues, or logs.
- Prefer a dedicated least-privilege application role rather than the Neon owner role.
- Rotate any connection secret that has been exposed outside the secret manager.
- Do not use production credentials in GitHub Actions unit-test jobs.

## Apply the initial migration

After selecting the correct Neon project and database, verifying a backup/restore path, and configuring `DATABASE_URL` securely:

```bash
npm install
npm run migrate
```

The migration runner uses a PostgreSQL transaction and advisory lock. It creates a migration ledger and applies each version once. It is not part of application startup, test, or build.

## Current limitations

Phase 2 provides the schema and persistence services. Phase 4 adds the authenticated dashboard and requires dashboard credentials at startup. The repository workflow does not connect to a live Neon database. No production migration has been run. Live Neon connection, least-privilege role validation, and migration review remain explicit operational steps.
