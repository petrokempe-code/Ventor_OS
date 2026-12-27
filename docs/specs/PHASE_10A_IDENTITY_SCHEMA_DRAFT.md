# Phase 10A — Identity and session schema draft

## Status

Draft migration and static contract tests only. The migration is deliberately **not registered** in `scripts/migrate.mjs`, is not applied, and is not included in the default dry-run output. No database connection is opened by this phase.

## Added schema

- `users`: normalized unique email, password-hash field, lifecycle status, credential version.
- `user_roles`: constrained `owner`, `operator`, and `viewer` assignments.
- `user_sessions`: SHA-256 token digest, credential version, idle and absolute expiry, revocation timestamp.
- `user_mfa_credentials`: encrypted TOTP secret material, 96-bit nonce, 128-bit authentication tag, key version, replay-prevention time-step.
- `user_mfa_recovery_codes`: salted hashes and one-time-use timestamp.

## Security decisions

- No plaintext session bearer token, TOTP secret, or recovery code column exists.
- Session records are invalidatable by revocation, expiry, user deletion, and credential-version changes (enforcement belongs to the service layer).
- MFA ciphertext requires an externally supplied key from a secret manager/runtime secret. This migration does not create or store that key.
- Role membership is explicit and constrained; route-level deny-by-default enforcement is a later phase.
- The existing `audit_events` table remains the security-event sink; event taxonomy and redaction are implemented in a later service phase.

## Verification

`test/identity-schema-draft.test.js` checks the draft's declared security contracts. These are static source assertions, not PostgreSQL integration tests. PostgreSQL syntax, constraints, query plans, and migration rollback behavior still require disposable-database integration tests before this migration can be registered.

## Next steps

1. Review the migration against the deployed PostgreSQL version and existing schema.
2. Add migration discovery/versioning and an explicit dry-run preview for all pending migrations.
3. Add disposable-PostgreSQL integration tests and rollback/restore verification.
4. Only then consider registering this migration. Live application remains separately gated and is not authorized by this PR.
