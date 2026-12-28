# Affiliate Conversion Import — Implementation Contract

**Module:** VENTURE OS / Affiliate Savings Engine  
**Status:** Draft implementation contract; read-only preview API, signed preview approval, explicit commit endpoint, transactional import service, PostgreSQL integration tests, and replay protection implemented; partner-specific adapters and production configuration remain release gates  
**Date:** 2026-12-27

## 1. Purpose

Import partner-reported conversion events into `affiliate_conversions` without fabricating events, double-counting commissions, or storing customer identity data. The import is an administrative operation and must never be exposed publicly.

## 2. Canonical preview record

Each input row accepted by the current preview API must contain only the following allowlisted fields. Unknown fields are rejected; the preview validator does not silently discard them.

| Field | Type | Rule |
|---|---|---|
| `programId` | UUID | Must reference an existing partner programme |
| `externalConversionRef` | string | Required stable partner event ID; max 200 chars |
| `status` | enum | `pending`, `approved`, `rejected`, `cancelled` |
| `amount` | decimal | Non-negative; decimal precision <= 2 |
| `currency` | string | Three-letter uppercase code |
| `offerId` | UUID/null | Must belong to the same programme when supplied |
| `occurredAt` | ISO-8601 timestamp with timezone | Partner event time; required by the current preview validator |

The current API does **not** accept `batchRef` as an input field. A future write importer must generate its own batch identifier server-side and persist it in the audit tables.

Never import names, email addresses, phone numbers, postal addresses, bank data, IP addresses, or raw user-agent values.

## 3. Source adapters

Do not guess a partner CSV layout. Each approved partner gets a versioned adapter with:
- documented source report and export format;
- explicit column mapping and timezone/currency rules;
- partner programme ID mapping;
- status mapping, including cancellation/reversal semantics;
- fixture files with synthetic data only;
- tests for malformed rows, duplicates, unknown statuses, and currency precision.

Partner-specific adapters remain disabled until the programme is approved and the report format has been inspected.

## 4. Idempotency and state handling

The database uniqueness key `(program_id, external_conversion_ref)` is the intended idempotency boundary for the future write importer.

- First import inserts the partner event.
- Re-importing the same event must not create a duplicate.
- A later partner status may update an earlier status under the importer policy: pending → pending/approved/rejected/cancelled; approved → cancelled; rejected and cancelled are terminal.
- A terminal state must not silently revert to pending or another state.
- A cancellation/reversal after approval is retained as a distinct auditable state transition.
- Changes to amount, currency, offer, or occurrence time are accepted only while the prior state is pending. An approved → cancelled transition may change only the status; if the cancellation row also changes commission values, offer, or occurrence time, quarantine it. Every accepted change records previous and new values in the append-only event ledger.
- Program-level row locking serializes imports for the same programme; the unique `(program_id, external_conversion_ref)` constraint remains the final idempotency guard.

The persistence service is exposed only through an authenticated two-phase admin flow. Preview requests perform SELECT-only validation and return a five-minute HMAC-signed token bound to the authenticated actor, programme, preview ID, normalized rows, and SHA-256 checksum. The commit endpoint accepts only that signed token plus confirm: true; it does not accept replacement row data. Tokens are rejected when altered, expired, or presented by another actor.\n\nA unique database index on affiliate_import_batches.preview_id makes each preview ID one-time. The batch insert and conversion writes occur in one transaction, so a replay fails without partial writes. The signing key must be configured as AFFILIATE_IMPORT_SIGNING_SECRET with at least 32 random bytes; without it, previews remain read-only and the commit endpoint is disabled. The key must be stored as a runtime secret, not committed to Git.

## 5. Batch processing requirements

The future importer must:
1. authenticate an administrator and enforce same-origin JSON requests;
2. validate the whole file before writing any rows;
3. reject oversized files, too many rows, invalid encodings, unknown programmes, unknown offers, duplicate IDs with conflicting values, and invalid dates;
4. generate a batch reference server-side and persist source filename (sanitized), source checksum, adapter/version, import timestamp, and row-level outcome;
5. use a database transaction for all-or-nothing batch writes, serialize programme imports, and apply the documented status-transition policy;
6. return inserted, updated, duplicate, quarantined, and rejected counts without exposing raw partner data;
7. never enable or publish offers as a side effect.

## 6. Required audit schema

The import-batch table must contain:
- UUID primary key;
- programme foreign key;
- adapter key and version;
- source checksum;
- sanitized source label;
- row counts by outcome;
- actor identifier;
- created timestamp.

The append-only conversion event table must contain:
- conversion foreign key;
- previous and new status;
- previous and new amount/currency where applicable;
- source batch foreign key;
- event timestamp and actor;
- unique partner event/version key where available.

The existing `import_batch_ref` field is not sufficient audit evidence by itself.

## 7. Release gates

Live imports remain disabled until:
- a partner programme is approved and its reporting terms are checked;
- one real export sample has been inspected (secrets and personal data redacted);
- a versioned adapter and synthetic fixture tests exist;
- batch and event-ledger migrations are reviewed and backed up;
- transaction and rollback tests pass;
- an administrator has reviewed the preview before commit.

## 8. Explicit non-goals

- No scraping of partner dashboards.
- No storing consumer personal data.
- No auto-approval of partner events.
- No automatic partner status assumptions.
- No live imports, external account access, database migration, or deployment as part of this contract.
