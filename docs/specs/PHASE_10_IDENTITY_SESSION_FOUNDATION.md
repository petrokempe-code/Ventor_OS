# Phase 10 — Identity and persistent-session foundation

## Status

Isolated implementation draft on `feat/phase-10-identity-session-foundation`. The current dashboard owner login and in-memory session manager remain unchanged. The new schema is deliberately not registered in `scripts/migrate.mjs`; no database connection or migration is initiated by this phase.

## Scope in this branch

- Draft normalized `users`, constrained `user_roles`, and `user_sessions` tables.
- A PostgreSQL-backed session-store service that persists only SHA-256 token digests.
- Opaque 256-bit bearer tokens; HttpOnly, SameSite=Strict cookies; Secure cookies when configured.
- Active-user and credential-version checks at creation and authentication.
- Idle expiry bounded by absolute expiry; explicit single-session and user-wide revocation.
- Unit tests for token handling, database actor derivation, expiry predicates, revocation, malformed cookies, and failed inserts.

## Correctness fix

An earlier isolated prototype awaited the INSERT query but referenced an undeclared result variable before checking whether a row was inserted. The implementation in this branch retains the query result and fails closed unless exactly one session row was inserted. A regression test covers drivers/test doubles that omit `rowCount` and return no rows.

## Not included / activation gates

1. Migration 002 remains a draft and is not part of the migration registry.
2. The service is not wired into login, logout, session middleware, or protected dashboard routes.
3. Password hashing, password reset, owner bootstrap, MFA, and route-level RBAC are not implemented here.
4. A disposable PostgreSQL integration test now applies migrations 001 and 002 in a temporary schema and exercises session create/authenticate/revoke. This verifies the draft against the PostgreSQL service version used in CI, but not against a live Neon database.
5. The migration must be reviewed against the supported PostgreSQL version and tested on a disposable database before registration.
6. Existing exposed database credentials must be rotated before any live Neon connection.
7. A live database migration, account creation, production deployment, or authentication cutover requires separate explicit authorization.

## Verification boundary

CI can establish unit tests, syntax checks, build success, and disposable PostgreSQL integration of the draft schema/session lifecycle. It cannot establish that Neon is reachable, that migration 002 is safe on a live database, or that public deployment is secure.
