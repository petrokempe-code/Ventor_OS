# Partner programme evidence record

**Purpose:** Record verifiable programme approval and operating conditions before an affiliate offer is enabled.
**Status:** Template only — not evidence of approval and not permission to publish an offer.

> Never enter customer data, credentials, private API keys, or unredacted partner exports in this file or Git.

## 1. Programme identity

- Partner legal entity:
- Programme name:
- Programme account / publisher ID (non-secret identifier only):
- Internal programme UUID:
- Official programme URL:
- Account owner / responsible operator:
- Date checked (UTC):
- Evidence location in approved secure storage:

## 2. Approval and contract

- Application submitted on:
- Approval status: `pending | approved | rejected | suspended`
- Approval date:
- Approved website / domain:
- Approved traffic sources:
- Current terms URL:
- Terms version / effective date:
- Terms last checked:
- Restrictions (brand bidding, incentives, email, social, sub-affiliates, geography):
- Evidence reviewed by:

**Gate:** A public programme page or submitted application is not proof of account approval. Attach or reference evidence from the authenticated partner account in approved secure storage.

## 3. Commercial event definition

- Qualifying event (exact partner wording):
- Commission model (fixed / percentage / tiered / other):
- Commission amount or formula:
- Currency:
- Gross or net:
- Validation / holding period:
- Attribution window:
- Attribution model / last-click rules:
- Cancellation / reversal conditions:
- Payout threshold and schedule:
- Tax / invoice requirements:
- Effective date and expiry:
- Source of each value (contract, dashboard, written partner confirmation):

Do not use estimates, public examples, or historical rates as current contractual values.

## 4. Tracking and destination

- Partner-issued tracking URL (store only if terms permit; otherwise secure reference):
- Destination URL checked:
- Tracking parameters preserved exactly: yes / no
- Redirect test date and result:
- Permitted link formats / deep-link rules:
- Required disclosure wording:
- URL or terms change notification process:

## 5. Report and adapter readiness

- Report format: CSV / XLSX / JSON / API / other
- Report timezone:
- Currency semantics:
- Status values and their exact meanings:
- External conversion reference field:
- Offer / product reference field:
- Timestamp field and format:
- Commission field and precision:
- Personal data present in original report: yes / no / unknown
- Redaction completed and independently checked: yes / no
- Redacted sample stored outside Git at:
- Adapter key and version:
- Mapping specification:
- Fixture coverage: valid rows / duplicates / conflicting references / reversals / malformed rows / currency precision / timezone edge cases
- Preview-only test result:
- Explicit commit test result in staging:

Do not add an adapter until a real, redacted sample and the partner's field semantics are available. Do not commit raw exports to this repository.

## 6. Publication review

- Editorial review completed by / date:
- Legal and privacy review completed by / date:
- Consumer-facing limitations and eligibility stated:
- Affiliate disclosure visible beside CTA:
- Source and last-checked date visible:
- Mobile and accessibility review:
- Destination link rechecked:
- Offer slug:
- Admin programme status verified as approved:
- Offer enabled and published by:
- Activation timestamp (UTC):
- Evidence record reviewer:

## 7. Final decision

- Decision: `blocked | approved for staging | approved for one-offer production activation`
- Outstanding blockers:
- Approver:
- Approval timestamp (UTC):

**No automatic activation:** This record is a checklist. Completing it does not itself change programme status, publish an offer, run a migration, or authorize production deployment.
