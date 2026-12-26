# Phase 6 — Management Workflows

## Objective

Turn the authenticated, read-only portfolio dashboard into a controlled management interface. Phase 6 introduces owner-initiated create and approval-decision workflows while preserving the existing approval boundary. It does not execute external actions.

## Existing foundations

- PostgreSQL repositories already support transactional business, project, and task creation with append-only audit events.
- The task planner assigns `ready` only to internal tasks; external, financial, production, and destructive tasks enter `pending_approval`.
- The approval service supports transactional approval requests and decisions.
- The dashboard currently exposes authenticated read-only endpoints.

## Scope and API contract

All write endpoints require an authenticated owner session, same-origin validation, JSON content type, and the existing 4 KiB request-body limit.

| Endpoint | Purpose | Result |
|---|---|---|
| `POST /api/businesses` | Create a business | 201 + persisted business |
| `POST /api/projects` | Create a project under an existing business | 201 + persisted project |
| `POST /api/tasks` | Plan and persist a task | 201 + task with planner-assigned status |
| `POST /api/approvals/:id/decision` | Approve or reject a pending request | 200 + decision record |

### Validation

- Business: non-empty name; lowercase slug matching `^[a-z0-9]+(-[a-z0-9]+)*$`; optional description with a bounded length.
- Project: valid business UUID, non-empty name, bounded optional description.
- Task: non-empty title; registered agent ID; one of the five known action classes; optional valid project UUID.
- Approval decision: only `approved` or `rejected`; optional bounded reason.
- Unknown fields are ignored or rejected consistently; SQL values remain parameterized.
- Invalid input returns 400, unauthenticated requests 401, cross-origin requests 403, missing database 503, and unexpected persistence failures a generic 503 without database details.

## Identity and audit

- Derive the actor from the authenticated owner identity, never from a client-supplied `createdBy`, `requestedBy`, or `decidedBy` field.
- Pass that server-derived identity to the existing repositories and approval service.
- Protected task creation, its approval request, and their audit events are committed in one database transaction.
- Preserve transactional audit writes. A successful mutation and its audit event must commit together.
- Do not expose raw SQL errors, database hostnames, credentials, or stack traces to the browser.

## Safety model

- Creating a task is planning, not execution.
- Internal tasks may be marked `ready`; every external, financial, production, or destructive task remains `pending_approval`.
- Approval changes only the approval record and task state. It must not trigger the underlying external action.
- Each protected action class (external, financial, production, destructive) receives a distinct pending approval record; internal tasks do not.
- No payments, messages, purchases, deployments, destructive operations, or automatic task execution are introduced in this phase.
- No schema migration is required for the initial workflow implementation.

## Required tests (TDD)

1. Write failing route tests before implementation for each valid create operation.
2. Prove unauthenticated and cross-origin write requests are rejected.
3. Prove client-supplied actor identity is ignored and server identity is audited.
4. Prove invalid UUIDs, invalid slugs, unknown agents/action classes, oversized bodies, and malformed JSON are rejected.
5. Prove external/financial/production/destructive tasks remain pending approval.
6. Prove approval decisions are restricted to pending requests and do not execute external work.
7. Prove persistence failures return generic errors without leaking sensitive details.
8. Run `npm test`, `npm run check`, and `npm run build`; verify the resulting GitHub Actions run before reporting completion.

## Implementation sequence

1. Extend the session manager with a safe authenticated actor accessor (or use the configured owner identity passed only by the server).
2. Add route-level red tests for the four write endpoints.
3. Wire the existing repositories and approval service into the dashboard server.
4. Add minimal forms and status feedback to the dashboard using text-only DOM rendering.
5. Add integration-level tests around transaction and audit behavior.
6. Verify CI. Keep the branch and pull request separate until reviewed.

## Implementation evidence

- Owner dashboard includes create-business, create-project, and plan-task forms.
- Pending approval cards expose explicit approve/reject decisions.
- Approval decision responses include `executionStarted: false`; no action runner is wired to approval.
- GitHub Actions run #51756179681: 52 tests passed, 0 failed; syntax check for 23 JavaScript files and build succeeded.

## Explicitly out of scope

- Live Neon connectivity and migrations (remain Phase 5 prerequisites).
- Multi-user accounts, role-based access control, tenant isolation, MFA, and rate limiting.
- Automatic execution of tasks or autonomous external actions.
- Public deployment.

## Acceptance criteria

- Owner can create a business, project, and task through authenticated UI/API.
- The actor is always derived server-side.
- Every mutation is transactionally audited.
- Approval decisions update state but never execute the approved work.
- All validation, authorization, security, and regression tests pass in GitHub Actions.
- No changes are merged to `main` as part of this phase.
