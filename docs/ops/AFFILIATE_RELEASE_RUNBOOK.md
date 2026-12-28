# Affiliate Savings Engine — Release and Operations Runbook

**Status:** Operational checklist; not a production deployment authorization.  
**Scope:** German affiliate savings portal, approved partner offers, click attribution, and conversion imports.

## 1. Release decision

The feature branch contains an implemented MVP. A passing CI run proves only that the checked-in code passed the automated test suite in GitHub Actions. It does not prove that a partner has accepted an application, a destination URL is valid, tracking is attributed correctly, the legal pages are complete, or a production database is safe to migrate.

Keep the public offer feed fail-closed. Do not mark an offer published or enabled until every gate below is evidenced.

## 2. Required evidence before any offer is activated

Create a release evidence record for each partner programme:

- Partner legal entity and programme name, with the approved partner-account evidence.
- Programme ID in the admin database and approval status.
- Current contract / terms URL and the date the terms were checked.
- Permitted traffic sources, brand bidding restrictions, disclosure rules, and attribution window.
- Exact commission model, qualifying event, validation period, reversal/cancellation rules, currency, and payout threshold, copied from the live partner account.
- A partner-issued destination/tracking URL, checked without changing its parameters.
- A redacted partner report sample. Remove customer names, email addresses, telephone numbers, postal addresses, account identifiers, and any other personal data before it enters the repository or admin import.
- A versioned parser/adapter, mapping document, synthetic fixtures, and tests for duplicates, malformed rows, status transitions, currency precision, and reversals.

Do not infer approval from a public programme page or a submitted application. Do not invent commission rates or use historical public examples as current contractual values.

## 3. Environment and secret configuration

Use a separate production environment and database. Do not reuse development credentials.

Required configuration:

- DATABASE_URL: TLS-enabled PostgreSQL connection for a dedicated least-privilege application role.
- DASHBOARD_USERNAME and DASHBOARD_PASSWORD: unique owner credentials; do not reuse other service passwords.
- AFFILIATE_IMPORT_SIGNING_SECRET: at least 32 cryptographically random bytes, unique to this deployment, stored only in the platform's secret manager.

Generate a secret locally with:

~~~bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
~~~

Never paste secrets into GitHub issues, pull requests, chat, logs, screenshots, or source files. .env is for local development only and must remain untracked.

The dashboard is currently a single-owner access gate, not multi-user RBAC. Do not expose it publicly until the hosting boundary, TLS, rate limiting, session policy, backup/restore, monitoring, and owner access procedures have been reviewed.

## 4. Migration procedure

The migration runner defaults to a dry run. The commands are intentionally distinct:

~~~bash
# No DB connection and no schema changes:
npm run migrate

# Apply only after backup, target confirmation, and explicit release approval:
npm run migrate -- --apply

# Verify the database after applying:
npm run db:verify
~~~

Before applying:

1. Confirm the exact target host, database name, and environment.
2. Confirm a recent backup exists and a restore has been rehearsed in an isolated environment.
3. Review migrations 001 and 003–006 against the target schema. Migration 002 remains intentionally excluded.
4. Confirm the migration role has only the required DDL privileges and the application role has only required runtime privileges.
5. Capture the current migration ledger and schema state.
6. Obtain explicit authorization for the production migration.

The runner uses a transaction and advisory lock. This does not replace a tested backup/restore plan. Do not run --apply as a routine deployment side effect.

## 5. Safe first activation

1. Deploy to a private staging environment first.
2. Apply reviewed migrations only to staging and run npm run db:verify.
3. Configure the signing secret and verify that preview returns writePerformed: false and a five-minute token.
4. Verify commit is unavailable when the signing secret is missing or invalid.
5. Test a synthetic partner report through preview and explicit commit in staging.
6. Confirm an identical repeat is handled as a duplicate and a replayed preview is rejected.
7. Confirm a conflicting external conversion reference is quarantined, not overwritten.
8. Confirm the event ledger rejects UPDATE, DELETE, and TRUNCATE under the production-equivalent database role.
9. Verify public pages, affiliate disclosures, privacy notice, imprint, contact path, accessibility, mobile layout, and all outbound links.
10. Only then enable and publish one approved offer with the partner-provided destination URL and verified terms timestamp.

Do not activate all offers at once. Start with one offer and a controlled observation window. Keep a record of the operator, timestamp, partner evidence, offer slug, destination URL fingerprint, and verification result.

## 6. Conversion import operations

For each partner report:

1. Download the report from the approved partner account using an authorized operator.
2. Keep the original file in the partner's approved secure storage; do not commit it to Git.
3. Remove personal data and verify the report period, programme, timezone, currency, and status semantics.
4. Run the partner-specific adapter locally or in the approved secure processing environment.
5. Inspect the normalized JSON output. Only the allowlisted fields in docs/specs/AFFILIATE_CONVERSION_IMPORT.md may reach the import API.
6. Submit a preview. Review every row count and every duplicate, quarantined, or rejected result.
7. Resolve unexpected conflicts with the partner before committing. Never change an external reference just to bypass idempotency.
8. An authorized administrator explicitly confirms the commit. The token is actor-bound, expires after five minutes, and cannot be replayed after a successful commit.
9. Reconcile imported totals against the partner report. Approved commission is not cash received; payout reconciliation must be tracked separately if/when implemented.
10. Retain the sanitized batch checksum and batch ID, not the raw report or personal data.

If a batch is ambiguous, incomplete, or unexpectedly large, stop. Do not commit partial or guessed mappings.

## 7. Monitoring and reconciliation

At minimum, review:

- public offer feed availability and fail-closed behavior;
- redirect errors and outbound click counts by offer/source;
- conversion counts by pending/approved/rejected/cancelled status;
- approved commission grouped by currency;
- import batch duplicate, quarantine, and rejection rates;
- partner dashboard totals versus internal records;
- cancellations/reversals and payout statements;
- application, database, and migration errors without logging secrets or personal data.

Do not aggregate different currencies into one revenue total. Distinguish pending commission, approved commission, and paid-out cash. Do not describe clicks or pending conversions as earnings.

## 8. Incident response and rollback

If an offer URL, partner approval, or terms become invalid:

1. Disable the offer in the admin interface immediately.
2. Verify that /go/:slug no longer redirects to the partner.
3. Preserve existing audit records; do not delete conversion or event history.
4. Record the incident, affected time window, partner communication, and corrective action.
5. Re-enable only after the partner and compliance evidence has been revalidated.

If an import is wrong, stop further imports and reconcile against the original partner report. Do not directly edit or delete the append-only audit ledger. Use a documented compensating status event only where the implemented transition rules permit it; otherwise quarantine and resolve through a reviewed corrective migration or code change.

Do not automatically roll back database migrations by dropping tables or deleting imported rows. The migration runner does not provide an automated down-migration path. Restore procedures must be rehearsed before production launch.

## 9. Open launch blockers

- Legal pages and editorial methodology must be implemented and reviewed.
- A partner must explicitly approve the programme and provide a live tracking URL.
- Partner-specific adapters and fixtures must be implemented from redacted real report samples.
- Production hosting, TLS, access control, monitoring, backups, restore, and database least privilege must be verified.
- Production migrations and deployment require separate explicit authorization.
- No live revenue, payout, or successful attribution is claimed until real partner records substantiate it.

## 10. Related specifications

- docs/specs/AFFILIATE_CONVERSION_IMPORT.md — normalized import contract.
- docs/businesses/AFFILIATE_SAVINGS_ENGINE.md — product and business specification.
- docs/DATABASE.md — database setup and migration process.
- docs/DASHBOARD.md — dashboard and authentication.
