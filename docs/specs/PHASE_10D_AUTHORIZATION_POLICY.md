# Phase 10D — Authorization policy primitives

## Status

Isolated draft on `feat/phase-10d-authorization-policy`, stacked on Phase 10C. This phase adds a small authorization decision primitive only. It does not wire policy checks into HTTP routes, dashboard handlers, session middleware, or database queries.

## Contract

- The persisted role vocabulary is constrained by migration 002 to `owner`, `operator`, and `viewer`.
- The policy receives an explicit role-to-permission map from its caller.
- No role receives implicit permissions; an omitted policy denies all permissions.
- A permission is granted only when at least one actor role has that exact permission in the supplied map.
- Unknown roles, malformed requests, and malformed policy definitions fail closed.
- The policy does not infer a business permission matrix from role names. Product owners must review and supply that matrix before route integration.

## Verification

Unit tests cover default-deny behavior, explicit grants, multiple actor roles, unknown roles, malformed requests, malformed policy definitions, and prototype-inherited properties.

## Not included / activation gates

- No production role matrix is selected or asserted in this phase.
- No route or API authorization is changed.
- No user-role grants are created or modified.
- No database migration, account creation, deployment, or authentication cutover is performed.
- Route integration requires a separately reviewed permission matrix and dedicated route-level tests.
