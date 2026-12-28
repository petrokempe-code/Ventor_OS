# Phase 10G — One-time initial owner bootstrap

## Purpose

Create the first active identity account and grant it the `owner` role without hard-coded credentials or an application startup side effect.

## Safety properties

- Requires explicit CLI mode: `--dry-run` or `--apply`.
- Reads email and password only from `OWNER_EMAIL` and `OWNER_PASSWORD` environment variables.
- Validates and normalizes email; password follows the existing 12–1024 character policy.
- Hashes the password with the existing scrypt credential implementation.
- Uses a PostgreSQL transaction and advisory transaction lock to prevent concurrent first-owner creation.
- Refuses to proceed if any user already exists.
- Creates the user and owner role atomically; failure rolls back both.
- Never logs the password or password hash.

## Activation boundary

Migration `002_identity_sessions_draft.sql` is intentionally excluded from the standard migration runner. The bootstrap script does not apply migrations and must not be run until migration 002 has been reviewed, backed up, and separately applied to the intended database.

The script has not been run against Neon or any live database. No owner account has been created.

## Operator procedure

1. Rotate any previously exposed database credential.
2. Apply migration 002 only after separate schema review and a verified restorable backup.
3. Set `OWNER_EMAIL` and `OWNER_PASSWORD` in a secure runtime environment or secret manager, not in source control.
4. Run `npm run bootstrap:owner -- --dry-run`.
5. Only after verifying the target database, run `npm run bootstrap:owner -- --apply` once.
6. Confirm the owner role and remove bootstrap secrets from the environment.
