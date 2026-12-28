# Phase 10F — Identity authentication HTTP routes

## Scope

This phase adds isolated HTTP endpoints for the identity authentication stack while preserving the existing dashboard login unchanged.

- `POST /api/identity/login`: validates same-origin JSON, applies the injected login limiter, delegates email/password verification to the authentication service, and sets the persistent session cookie only on success.
- `GET /api/identity/session`: checks the persistent session store.
- `POST /api/identity/logout`: revokes the persistent session and clears its cookie.

## Activation boundary

The routes are inert unless `identityAuth` is explicitly injected into `createDashboardServer`. The current `src/server.js` does not inject it. No identity schema migration is enabled, no owner account is created, and no existing dashboard/API route is switched to the new identity session.

## Required before activation

1. Review and separately approve migration 002; take and verify a restorable database backup.
2. Rotate the previously exposed Neon credential and configure a least-privilege application role.
3. Implement a one-time owner bootstrap with a user-supplied email and secret managed outside source control.
4. Configure a production-appropriate distributed rate limiter and a privacy-reviewed rate-limit key.
5. Define and test the owner/operator/viewer permission matrix before enforcing protected route policies.
6. Add CSRF/origin, secure-cookie, session revocation, lockout, and operational recovery tests.
7. Perform staging migration and end-to-end testing before any production cutover.

## Verification

The route tests use injected test doubles and do not connect to a live database. CI must pass before this change is considered mergeable.
