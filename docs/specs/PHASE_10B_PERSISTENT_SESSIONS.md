# Phase 10B — Persistent session store

## Status

Implemented as an isolated PostgreSQL-backed service with unit tests using a deterministic pool double. It is not yet wired into dashboard login or route authorization. The current environment-configured owner login remains unchanged until identity/password authentication is delivered and verified as one coherent cutover.

## Lifecycle

- Creates 256-bit random opaque bearer tokens.
- Persists only the SHA-256 token digest in `user_sessions`.
- Issues a `Secure` cookie when configured, always `HttpOnly`, `SameSite=Strict`, and `Path=/`.
- Creates sessions only for active users with the exact current credential version.
- Authenticates via a single conditional PostgreSQL update that checks user status, credential version, revocation, idle expiry, and absolute expiry, then extends idle expiry without exceeding absolute expiry.
- Supports single-session logout/revocation and user-wide revocation.
- Rejects malformed cookies before making a database call.

## Configuration

The service accepts an injected PostgreSQL-compatible pool, idle TTL, absolute TTL, secure-cookie setting, and clock. TTLs are bounded to 30 days; idle TTL cannot exceed absolute TTL. Production use must set secure cookies and run behind HTTPS.

## Verification

The unit tests assert token hashing, absence of raw tokens in SQL parameters, actor derivation from database rows, expiry/revocation predicates, and input validation. These tests use a pool double; they do not prove PostgreSQL integration, migration compatibility, multi-instance behavior, or live database availability.

## Activation gate

Before replacing the current in-memory session manager:
1. Add disposable PostgreSQL integration tests against the exact supported server version.
2. Register and review migration 002 only after migration discovery/dry-run behavior is extended to cover it.
3. Implement password-hash based user login and controlled owner bootstrap.
4. Wire asynchronous session validation into every protected route, including management writes and read APIs.
5. Verify CSRF/origin policy, cookie settings, credential-version invalidation, and rollback behavior.
6. Rotate the database credential previously exposed in chat before any live Neon connection.

No live database connection, migration, account creation, credential rotation, or deployment was performed by this phase.
