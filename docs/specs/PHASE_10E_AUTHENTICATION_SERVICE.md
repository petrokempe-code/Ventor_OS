# Phase 10E — Authentication service

## Status

Isolated draft on `feat/phase-10e-authentication-service`, based on the Phase 10C password-credential branch. This phase composes password verification with the persistent-session primitive; it does not change the running dashboard login.

## Contract

- Normalize and validate email input before lookup.
- Require an injected rate-limit decision function; authentication is denied unless it explicitly returns `true`.
- Require a precomputed dummy scrypt hash. Unknown-account and malformed-email paths perform dummy password verification to reduce account-enumeration timing differences.
- Verify password hashes using the existing scrypt verifier.
- Only active users with valid credentials receive a persistent session bound to their current credential version.
- Return the same `null` result for unknown users, disabled users, malformed credentials, wrong passwords, and rate-limit denial.
- Database and infrastructure errors are not converted into successful authentication.
- No role is inferred or assigned by this service.

## Security boundaries

- The caller must supply a privacy-reviewed, stable rate-limit key; this module does not collect IP addresses or device fingerprints.
- The caller is responsible for implementing a distributed or otherwise production-appropriate limiter. An in-memory limiter is not silently substituted.
- The dummy hash must be generated once with the same scrypt parameters and supplied through secret/configuration management; it must never be a real user's hash.
- No HTTP route, cookie response, CSRF policy, login UI, logout flow, MFA, password reset, or account bootstrap is wired here.
- No database migration, live database access, deployment, or authentication cutover is performed.

## Verification

Unit tests cover successful session issuance, unknown users, wrong passwords, disabled users, rate-limit denial, malformed inputs, and required security configuration.
