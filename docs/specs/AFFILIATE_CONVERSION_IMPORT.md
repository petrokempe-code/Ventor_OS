# Affiliate Conversion Import — Implementation Contract

**Module:** VENTURE OS / Affiliate Savings Engine  
**Status:** Approved technical contract; adapter implementation pending partner format and credentials  
**Date:** 2026-12-27

## 1. Purpose

Import partner-reported conversion events into `affiliate_conversions` without fabricating events, double-counting commissions, or storing customer identity data. The import is an administrative operation and must never be exposed publicly.

## 2. Canonical record

Each normalized row accepted by the current preview API must contain exactly the following allowlisted fields (no extra fields are accepted):

| Field | Type | Rule |
|---|---|---|
| `programId` | UUID | Must reference an existing partner programme |
| `externalConversionRef` | string | Required stable partner event ID; max 200 chars |
| `status` | enum | `pending`, `approved`, `rejected`, `cancelled` |
| `amount` | decimal | Finite, non-negative; decimal precision <= 2 |
| `currency` | string | ISO-like uppercase three-letter code |
| `offerId` | UUID/null | Must belong to the same programme when supplied |
| `occurredAt` | ISO-8601 timestamp with timezone | Partner event time, not import time; required by the current preview validator |
| `batchRef` | string | Generated import batch identifier |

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

The database uniqueness key `(program_id, external_conversion_ref)` is the idempotency boundary.

- First import inserts the partner event.
- Re-importing the same event must update the existing record, not create a duplicate.
- A later partner status may update an earlier status (for example, pending → approved or pending → rejected).
- A terminal state must not silently revert to pending.
- A cancellation/reversal after approval must be retained as a distinct auditable state transition; the current schema only stores the latest state, so a separate append-only event ledger is required before production reconciliation.
- Currency and commission corrections must be traceable to the source report and batch.

Until the append-only ledger exists, imports that would change an already terminal conversion or alter its amount/currency must be quarantined for manual review rather than overwritten.

## 5. Batch processing

The importer must:
1. authenticate an administrator and enforce same-origin JSON requests;
2. validate the whole file before writing any rows;
3. reject oversized files, too many rows, invalid encodings, unknown programmes, unknown offers, duplicate IDs with conflicting values, and invalid dates;
4. assign a batch reference and persist source filename (sanitized), source checksum, adapter/version, import timestamp, and row-level outcome;
5. use a database transaction for all-or-nothing batch writes;
6. return inserted, updated, duplicate, quarantined, and rejected counts without exposing raw partner data;
7. never enable or publish offers as a side effect.

## 6. Required schema additions before live import

Add an import-batch table with:
- UUID primary key;
- programme foreign key;
- adapter key and version;
- source checksum;
- sanitized source label;
- row counts by outcome;
- actor identifier;
- created timestamp.

Add an append-only conversion event table with:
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
