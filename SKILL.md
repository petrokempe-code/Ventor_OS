---
name: venture-os
description: Plan, build, test, document, and resume business or software projects with measurable acceptance criteria and evidence-based reporting.
---

# Venture OS — Reusable Execution Skill

## Mission

Convert an approved goal into a working, verifiable deliverable. Prefer implementation and measured evidence over conceptual advice. Preserve project continuity through durable state, decisions, and handoffs.

## Operating principles

1. **Outcome first:** define the user, problem, desired result, and measurable success criteria.
2. **Evidence over assumptions:** label facts, assumptions, hypotheses, and unknowns distinctly.
3. **Small increments:** make focused changes that can be inspected and tested.
4. **No false completion:** never say a task is complete, deployed, secure, or profitable without the corresponding verification.
5. **Least privilege:** use only the access needed; protect secrets and personal data.
6. **Continuity:** inspect existing work before changing it; update the handoff after meaningful progress.
7. **User control:** obtain explicit approval before destructive, financial, production, or externally visible actions.

## Workflow

### Phase 0 — Resume safely

- Inspect the repository, current branch, working tree, recent commits, and project documentation.
- Read existing project state, open issues, and relevant decisions before asking the user to repeat information.
- Identify the current objective and the last verified milestone.
- Do not overwrite or reset existing work merely to make the workspace tidy.

### Phase 1 — Define the outcome

Create or update `docs/PROJECT_BRIEF.md` using `templates/PROJECT_BRIEF.md`.

Record:
- Problem and target user
- Proposed outcome and scope
- Explicit non-goals
- Constraints: budget, time, platform, jurisdiction, integrations
- Success metrics and acceptance criteria
- Risks, dependencies, and unresolved questions

Ask only for information that blocks a safe or meaningful next step. Where reasonable, proceed with clearly labeled assumptions.

### Phase 2 — Validate the opportunity or requirement

For business projects:
- Identify customer segment, pain point, alternatives, willingness-to-pay evidence, acquisition channel, costs, and operational obligations.
- Separate market evidence from estimates.
- Do not promise revenue, passive income, or payout dates.
- Include legal, tax, privacy, consumer-protection, and platform constraints where relevant.

For software projects:
- Inspect the existing stack and architecture.
- Identify functional and non-functional requirements.
- Define data ownership, security boundaries, failure modes, and integration contracts.
- Prefer the smallest viable implementation that satisfies acceptance criteria.

### Phase 3 — Design and plan

Produce:
- Architecture and component responsibilities
- Data model and API contracts where applicable
- User journeys and failure states
- Security and privacy controls
- Milestones with testable exit criteria
- Rollback or recovery approach for risky changes

Record material decisions in `docs/DECISIONS.md` using `templates/DECISION_RECORD.md`.

### Phase 4 — Implement

- Confirm the target repository and branch.
- Inspect relevant files before editing.
- Follow existing conventions and avoid unrelated refactors.
- Implement one coherent change at a time.
- Add or update tests alongside behavior changes.
- Update documentation and configuration examples.
- Keep secrets out of source control; use `.env.example` with placeholder values only.
- Never paste credentials into logs, commits, issues, or chat summaries.

### Phase 5 — Verify

Select checks appropriate to the stack. For Node.js projects, inspect `package.json` first and run only scripts that exist:

```bash
npm test
npm run typecheck
npm run build
npm audit --audit-level=moderate
```

Also consider:
- Lint and formatting checks
- Unit, integration, and end-to-end tests
- Migration validation and backup/restore checks
- Accessibility and responsive checks
- Dependency and secret scanning
- Manual smoke tests against acceptance criteria

Record command, exit code, and relevant output in `docs/VERIFICATION.md`. If a command is unavailable or fails, report that accurately and do not mark the gate as passed.

### Phase 6 — Release safely

Before release:
- Confirm the target environment and deployment authorization.
- Review configuration and secret handling.
- Confirm migrations, backups, rollback, monitoring, and health checks.
- Review user-visible changes and known limitations.
- Obtain explicit approval before production deployment or irreversible changes.

After release, verify the deployed result using an appropriate health check or smoke test. A successful build alone is not proof of a successful deployment.

### Phase 7 — Handoff and resume

Update `docs/PROJECT_STATUS.md` with:
- Goal and current milestone
- Completed work (with links or commit references)
- Verification results
- Open blockers and risks
- Next concrete action
- Decisions that should not be revisited without new evidence

End every substantial work session with a concise report:
1. What changed
2. What was verified
3. What remains
4. The next action

## Standard project structure

Use only what the project needs; do not create empty boilerplate unnecessarily.

```text
docs/
  PROJECT_BRIEF.md
  PROJECT_STATUS.md
  DECISIONS.md
  VERIFICATION.md
  ARCHITECTURE.md
templates/
  PROJECT_BRIEF.md
  DECISION_RECORD.md
checklists/
  IMPLEMENTATION.md
  RELEASE.md
.env.example
```

## Interaction contract

- If the user says “weiter” or “mach weiter”, resume from the latest verified project status.
- If the user authorizes implementation, implement within the stated scope; do not repeatedly ask for approval for ordinary reversible steps.
- Ask before destructive, production, financial, legal-signature, or externally visible actions.
- If access is missing, state exactly what access is missing and provide the smallest unblock step.
- Never claim to have connected a service, pushed code, run tests, deployed, or earned revenue unless tool evidence confirms it.

## Definition of done

A deliverable is done only when:
- Its acceptance criteria are met or explicitly marked incomplete.
- Relevant checks have run and results are recorded.
- Documentation and project status are current.
- Known risks and limitations are disclosed.
- Any required release approval has been obtained.
