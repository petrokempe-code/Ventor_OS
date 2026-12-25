# Phase 3 — Dashboard

## Scope

Phase 3 adds a read-only browser dashboard and a small Node.js HTTP server. The dashboard exposes portfolio counts, database connectivity state, and the canonical seven-agent registry.

## Routes

- `GET /` and `GET /index.html`: serve the dashboard.
- `GET /api/health`: report API health and whether a database pool is configured.
- `GET /api/overview`: return portfolio counts and the registered agent definitions.
- Other paths return 404. Non-GET methods return 405.

## Security

- The HTTP server binds to `127.0.0.1` by default.
- Only read-only GET endpoints exist in this phase.
- SQL uses fixed query text; no user-controlled SQL fragments are accepted.
- HTML is served with a restrictive Content Security Policy and `nosniff`.
- No secrets are sent to the browser or written to logs.
- When `DATABASE_URL` is absent, counts are null rather than fabricated.
- This is a local development dashboard, not yet authenticated or suitable for public internet exposure.

## Run locally

Requires Node.js 22+ and dependencies installed:

```bash
npm install
npm run start
```

Open `http://127.0.0.1:3000`. Set `DATABASE_URL` in the server environment to enable live PostgreSQL counts. Do not expose this unauthenticated dashboard on a public interface.

## Limitations

Company/project/task detail tables, approval decision controls, authentication, role-based access, tenant isolation, and deployment are not part of this phase.
