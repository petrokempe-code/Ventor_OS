# VENTURE OS Database Setup

## Runtime

VENTURE OS uses PostgreSQL through the Node.js `pg` driver. Neon is the target hosted PostgreSQL service.

## Configure the connection

Set `DATABASE_URL` in the runtime environment or a local, untracked `.env` file. The value must be a PostgreSQL connection URL with TLS enabled.

- Never commit `.env`.
- Never paste credentials into source files, issues, or logs.
- Prefer a dedicated least-privilege application role rather than the Neon owner role.
- Rotate any connection secret that has been exposed outside the secret manager.
- Do not use production credentials in GitHub Actions unit-test jobs.

## Verify connectivity

The authenticated `GET /api/health` endpoint performs a real `SELECT 1` probe whenever a pool is configured. It reports separate `databaseConfigured` and `databaseReachable` booleans. On connection failure it returns a generic 503 response and does not expose hostnames, SQL errors, or credentials.

The dashboard reports the database as connected only after the probe succeeds. A configured URL alone is not evidence of a working connection.

## Apply the initial migration

After selecting the correct Neon project and database, verifying a backup/restore path, and configuring `DATABASE_URL` securely:

```bash
npm install
npm run migrate
```

The migration runner uses a PostgreSQL transaction and advisory lock. It creates a migration ledger and applies each version once. It is not part of application startup, test, or build. Review the SQL and target database before running it.

## Current limitations

The schema and persistence services are implemented, and Phase 5 adds an explicit live connectivity probe. No live Neon connection or production migration has yet been verified. A passing unit test with a fake pool does not prove that the configured Neon project is reachable.
