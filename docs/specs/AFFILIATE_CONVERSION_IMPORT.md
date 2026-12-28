# Affiliate Conversion Import — Implementation Contract

**Module:** VENTURE OS / Affiliate Savings Engine  
**Status:** Normalized JSON preview and two-phase admin import implemented; partner-specific adapters and production readiness remain release gates.  
**Date:** 2026-12-28

## 1. Purpose

Import partner-reported conversion events into `affiliate_conversions` without fabricating events, double-counting commissions, or storing customer identity data. Import operations are administrative and must never be exposed publicly.

The current implementation accepts normalized JSON rows. It does not yet parse partner CSV exports or connect to partner dashboards.

## 2. Canonical preview record

Each input row accepted by the preview API must contain only the allowlisted fields below. Unknown fields are rejected rather than silently discarded.

| Field | Type | Rule |
|---|---|---|
| `programId` | UUID | Must reference an existing partner programme |
| `externalConversionRef` | string | Required stable partner event ID; max 200 chars |
| `status` | enum | `pending`, `approved`, `rejected`, `cancelled` |
| `amount` | decimal string | Non-negative; maximum two decimal places |
| `currency` | string | Three-letter uppercase code |
| `offerId` | UUID/null | When supplied, must belong to the same programme |
| `occurredAt` | ISO-8601 timestamp | Timezone required |

The current API does not accept `batchRef` as an input field. The importer generates its own batch identifier server-side.

Never import names, email addresses, phone numbers, postal addresses, bank data, IP addresses, or raw user-agent values.

## 3. Source adapters

Do not guess a partner CSV layout. Each approved partner needs a versioned adapter with:

- documented source report and export format;
- explicit column mapping and timezone/currency rules;
- partner programme ID mapping;
- status mapping, including cancellation/reversal semantics;
- synthetic fixture files;
- tests for malformed rows, duplicates, unknown statuses, and currency precision.

Partner-specific adapters remain a release gate. The current `admin-normalized-json` adapter accepts only normalized rows supplied by an authenticated administrator; it does not establish that a partner has approved the programme or that a reported conversion is genuine.

## 4. Two-phase approval, idempotency, and state handling

### Preview phase

`POST /api/affiliate/import/preview`:

- requires an authenticated dashboard session, same-origin request, and JSON content type;
- accepts at most 500 normalized rows and a 256 KB request body;
- checks programme existence and offer ownership;
- validates rows and compares references with existing conversions;
- performs read-only database queries and returns `writePerformed: false`;
- when a valid signing secret is configured, returns a five-minute HMAC-SHA-256 signed preview token.

The signed token binds the preview ID, authenticated actor, programme, normalized preview rows, and SHA-256 checksum. The client cannot alter the signed rows or substitute a different actor/programme at commit time.

### Commit phase

`POST /api/affiliate/import/commit`:

- requires a separate explicit administrator confirmation (`confirm: true`);
- accepts the signed preview token, not replacement row data;
- verifies signature, expiry, and actor binding;
- rechecks programme approval and offer ownership inside the import transaction;
- writes the batch, conversion rows, event ledger, and outcome counters atomically.

Tokens expire after five minutes. A token signed for one actor cannot be used by another actor. If `AFFILIATE_IMPORT_SIGNING_SECRET` is missing or shorter than 32 bytes, preview remains read-only and commit is disabled. Configure a unique random secret in runtime configuration; never commit the secret to Git or reuse dashboard/database credentials.

### Replay protection

Each preview receives a UUID. Migration `006_affiliate_preview_commit_idempotency.sql` adds a unique partial index on `affiliate_import_batches.preview_id`. A successful commit consumes that preview ID. A repeated commit fails with HTTP 409, and the transaction rolls back without creating another conversion or batch. The database unique index is the final replay guard; the HMAC token alone is not treated as one-time storage.

### Conversion idempotency and transitions

The database uniqueness key `(program_id, external_conversion_ref)` is the conversion-level idempotency boundary.

- First import inserts the partner event.
- Re-importing identical values is counted as a duplicate.
- Conflicting values for an existing reference are quarantined unless the documented transition policy permits the change.
- Allowed transitions: pending → pending/approved/rejected/cancelled; approved → cancelled; rejected and cancelled are terminal.
- Changes to amount, currency, offer, or occurrence time are accepted only while the prior state is pending.
- An approved → cancelled transition may change status only. Any simultaneous economic, offer, or occurrence-time change is quarantined.
- Every accepted update records previous and new values in the append-only event ledger.
- Program-level row locking serializes imports for the same programme; unique constraints remain the final idempotency guards.

## 5. Batch processing and audit

The import service validates the full normalized batch before opening its transaction. The transaction locks the approved programme, validates offer ownership, creates an import batch, processes conversion rows, appends audit events, and updates counters. A failure rolls back the transaction.

The import-batch table records programme, adapter key/version, source checksum, sanitized source label, row counters, actor, and timestamp. The conversion event ledger records conversion and batch references, row number, event key, previous/new status and amount/currency, actor, and timestamp.

Database triggers reject UPDATE, DELETE, and TRUNCATE against the event ledger. PostgreSQL superusers/table owners can still bypass or disable triggers; production database roles must therefore follow least-privilege practices.

The importer does not store raw partner payloads or customer personal data. It does not enable or publish affiliate offers as a side effect.

## 6. Verification evidence

The GitHub Actions run for commit `9b10edfa16173bdc1703416bdf8b91172f535610` completed successfully:

- 138 automated tests passed;
- 0 tests failed;
- PostgreSQL integration test passed;
- JavaScript syntax check passed;
- source build passed.

The integration suite verifies transaction persistence, preview replay rejection, and the append-only audit trigger behavior. These are automated test results, not evidence of a production deployment or real partner conversions.

## 7. Release gates

Do not treat the feature as production-ready until all of the following are complete:

- a partner programme is approved and its reporting terms are checked;
- a real partner export sample has been inspected with secrets and personal data redacted;
- a versioned partner-specific adapter and synthetic fixture tests exist;
- database migrations 004–006 have been reviewed against the target schema and a backup/restore path has been verified;
- the production signing secret is generated, stored, and rotated through secure runtime configuration;
- production database credentials use least privilege and the production environment is separately verified;
- an administrator has reviewed each preview and explicitly confirmed each commit.

No production migration, live partner import, offer publication, or public deployment is authorized by this specification.

## 8. Explicit non-goals

- No scraping of partner dashboards.
- No importing consumer personal data.
- No automatic partner or conversion approval.
- No assumptions about partner approval, destination URLs, commissions, or revenue.
- No automatic enabling or publishing of offers.
- No live imports or production database changes without separate review and authorization.
