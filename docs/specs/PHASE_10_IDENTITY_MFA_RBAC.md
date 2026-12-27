# Phase 10 — Identity, MFA, sessions, and authorization design

## Status

Design-only proposal. No authentication behavior, database schema, credentials, or deployment settings are changed by this document.

## Current baseline

The application currently has a single environment-configured dashboard owner, process-local sessions, HttpOnly/SameSite cookies, and process-local login rate limiting. Sessions are lost on restart and are not shared across instances. There is no multi-user identity model, MFA, or role-based authorization. The current rate limiter is not a distributed control.

## Goals

1. Require a second factor for privileged owner access before any public exposure.
2. Persist revocable sessions in PostgreSQL without storing bearer tokens in plaintext.
3. Introduce explicit users, roles, and authorization checks at the server/API boundary.
4. Preserve approval gates: authentication or role membership must never automatically execute external, financial, production, or destructive actions.
5. Keep local development usable without silently weakening production security.

## Proposed architecture

### A. Identity model

Introduce an `users` table with a stable UUID, normalized unique email/username, password hash, status, timestamps, and a credential-version counter. Replace the single shared environment password with a controlled bootstrap-owner flow. Passwords must use a maintained password-hashing implementation (Argon2id preferred; scrypt as a reviewed fallback), unique salts, and parameter settings benchmarked for the deployment runtime.

Do not store plaintext passwords or reversible password encryption. Do not log submitted credentials.

### B. Persistent sessions

Introduce a `user_sessions` table containing:
- session UUID and user UUID foreign key;
- SHA-256 digest of a cryptographically random, high-entropy opaque token;
- created, last-seen, and absolute-expiry timestamps;
- revoked timestamp and optional coarse device/session label.

The raw token is returned only once in a cookie; only its digest is stored. Use Secure, HttpOnly, SameSite=Strict, Path=/ cookies in production. Rotate the token after authentication and privilege changes. Enforce idle and absolute expiry, revoke on logout/password reset/user disable, and support revoking all sessions for a user via credential-version changes. Never trust a client-provided user ID or role.

### C. MFA

Use TOTP (RFC 6238) with a standard authenticator app as the first supported second factor. Enrollment must be a staged flow: generate secret, display provisioning URI/QR only to an authenticated user, require a valid code to confirm enrollment, then enforce MFA at subsequent login.

TOTP secrets are recoverable by the verifier and therefore must be encrypted at rest using authenticated encryption (AES-256-GCM or an approved equivalent). The encryption key must come from a dedicated secret manager/runtime secret, never source control or the database. Define key versioning and rotation before production use.

Generate single-use recovery codes from a cryptographically secure random source; store only salted hashes, consume atomically, and show each code once. Rate-limit TOTP and recovery-code attempts separately. Prevent replay of the same accepted time-step. MFA reset requires a separately audited recovery procedure; support staff must not be able to silently bypass MFA.

### D. Role-based access control

Start with narrowly defined roles:
- `owner`: full administrative access, user/role management, security settings;
- `operator`: manage businesses/projects/tasks and review approval queues, but cannot change owners or security configuration;
- `viewer`: read-only access to explicitly permitted portfolio data.

Authorization is deny-by-default and enforced in server handlers/services, not only in dashboard UI. Derive the actor from the verified session. Validate ownership/tenant scope on every resource lookup and mutation. Do not accept role names, actor IDs, or tenant IDs as authoritative request fields.

Business-level membership and isolation should be introduced only with an explicit tenant model and tests proving cross-business access is denied. Until then, do not claim tenant isolation.

### E. Auditability

Record security events for login success/failure, MFA enrollment/disable, recovery-code use, session creation/revocation, password changes, user disablement, role changes, and denied privileged actions. Audit payloads must exclude passwords, raw session tokens, TOTP secrets, recovery codes, and full authentication headers.

## Delivery sequence

1. **10A — Identity and session schema:** migration draft, schema constraints/indexes, repository interfaces, migration dry-run tests. No live migration.
2. **10B — Persistent session service:** hashed opaque tokens, expiry/revocation, cookie rotation, CSRF/origin checks, integration tests against a disposable PostgreSQL instance.
3. **10C — MFA:** TOTP enrollment/verification, encrypted secret storage, recovery codes, replay prevention, rate limits, recovery audit trail.
4. **10D — RBAC:** roles, server-side authorization middleware, resource-scope checks, user administration, negative authorization tests.
5. **10E — Security verification:** dependency audit, session/MFA threat review, backup/restore review, operational runbook, deployment configuration review.

Each stage is a separate pull request with CI evidence. Do not combine a schema migration with an unreviewed live database action.

## Acceptance criteria

- No plaintext passwords, session tokens, TOTP secrets, or recovery codes are persisted or logged.
- A session is invalid after logout, revocation, user disablement, expiry, or credential-version change.
- Production cookies are Secure, HttpOnly, and SameSite=Strict.
- MFA cannot be bypassed by omitting a request field or calling an alternate API route.
- TOTP replay and recovery-code reuse are rejected.
- Every privileged API route has explicit deny-by-default authorization tests.
- Operator and viewer roles cannot access owner-only user/security administration.
- Cross-business access is denied wherever a business scope is introduced.
- Approval decisions remain separate from execution; no action is auto-executed by a role change or successful login.
- All database migrations remain dry-run by default and require separately authorized target-specific execution.

## Operational constraints

- Keep the dashboard bound to localhost until the complete security review passes.
- Do not use the previously exposed database credential; rotate it before any live Neon connection.
- No live database connection, migration, secret creation, MFA enrollment, or deployment is authorized by this design.
- Production deployment requires HTTPS, secret-manager-backed keys, a distributed rate limiter, monitoring, backup/restore validation, and an incident/recovery runbook.

## Out of scope

Social login, passkeys/WebAuthn, SSO/SAML, external customer self-registration, delegated support access, and automatic execution of approved tasks. These require separate threat models and product decisions.
