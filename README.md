# VENTURE OS

VENTURE OS is an approval-aware operating kernel for building and coordinating a portfolio of independent digital businesses. This repository currently stages the approved specification and Phase 1 implementation in the existing `Ventor_OS` GitHub repository.

## Current milestone

Phase 1 establishes:
- A canonical registry for seven specialist roles.
- A deterministic task planner with fail-closed approval gates.
- Node.js tests, syntax checks, and a reproducible build.
- GitHub Actions continuous integration.

The planner creates task plans only. It does not execute external actions, process payments, send customer messages, modify production systems, or run database migrations.

## Repository map

- `docs/specs/VENTURE_OS_SPEC.md` — approved product and technical specification.
- `docs/plans/2026-12-25-venture-os-phase-1.md` — testable implementation plan.
- `docs/ARCHITECTURE.md` — Phase 1 module boundaries and task flow.
- `src/agents/registry.js` — seven specialist role definitions.
- `src/core/task-planner.js` — approval-aware task planning.
- `test/` — automated tests.
- `scripts/` — syntax check and build scripts.
- `.github/workflows/ci.yml` — CI pipeline.

## Requirements and local commands

Requires Node.js 22 or newer. No third-party package installation is required.

```bash
npm test
npm run check
npm run build
```

## Safety

- Internal tasks may be planned as ready.
- External, financial, production, and destructive tasks remain pending human approval.
- Phase 1 has no live execution adapters.
- Secrets belong in secure runtime configuration, never in source control.
- Revenue, deployment, and production readiness are not claimed without evidence.

## Repository staging note

The connected GitHub integration currently does not expose repository creation. Work is therefore staged on `feature/venture-os-phase-1` in `petrokempe-code/Ventor_OS`. The dedicated `venture-os` repository should be created and migrated to when repository-administration access is available.
