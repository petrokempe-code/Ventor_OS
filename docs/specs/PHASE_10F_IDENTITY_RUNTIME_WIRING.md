# Phase 10F — Identity runtime wiring

## Scope

This phase wires the existing identity authentication service and persistent session store into the application process behind an explicit opt-in runtime flag.

## Runtime behavior

- Identity authentication is disabled by default.
- Non-production enablement requires `IDENTITY_AUTH_ENABLED=true`, a TLS PostgreSQL `DATABASE_URL`, and a precomputed scrypt `IDENTITY_DUMMY_PASSWORD_HASH`.
- When enabled, `/api/identity/login`, `/api/identity/session`, and `/api/identity/logout` use the persistent PostgreSQL session store.
- The existing dashboard login and session flow remain unchanged.
- Production enablement is deliberately rejected until a distributed rate limiter, reviewed user bootstrap, migration approval, and rollout controls are implemented.

## Security boundaries

- No migration is added to the migration runner.
- No database is contacted by this change or by CI except existing isolated integration-test databases.
- No production credentials, users, roles, or sessions are created.
- No production deployment or authentication cutover occurs.
- The process-local limiter is development/test-only and is not suitable for multi-instance production.

## Required next steps before production

1. Review and approve the identity schema migration and backup/restore procedure.
2. Implement a shared distributed rate limiter and trusted proxy/IP handling.
3. Define and test owner/operator/viewer permissions.
4. Implement a separately authorized first-owner bootstrap with one-time secret handling.
5. Update the login UI and protected route authorization as a separate cutover.
6. Run staging verification before any production migration or deployment.
