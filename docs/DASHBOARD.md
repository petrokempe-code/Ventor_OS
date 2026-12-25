# VENTURE OS — Authenticated Portfolio Dashboard

## Scope

The dashboard now requires an owner login before returning portfolio or system API data. Static HTML, CSS, and JavaScript are served publicly, but contain no portfolio data.

## Authentication routes

- `POST /api/login`: validates the configured owner credentials and issues a session cookie.
- `GET /api/session`: reports whether the current browser session is authenticated.
- `POST /api/logout`: revokes the current session and clears its cookie.
- `GET /api/health`, `GET /api/overview`, and `GET /api/data`: require a valid session.
- `GET /api/health` performs a real `SELECT 1` connectivity probe and distinguishes configured from reachable.
- `GET /api/overview` returns portfolio counts and the seven registered agents.
- `GET /api/data` returns up to 50 businesses, projects, tasks, and pending approvals per collection. It is read-only and returns empty collections when no database is configured.
- The dashboard displays those records using DOM `textContent`; database values are not interpolated into HTML.
- Login accepts JSON only and limits the request body to 4 KiB.
- Login and logout reject a supplied cross-origin Origin header.

## Session controls

- Opaque 256-bit random session tokens.
- Only a SHA-256 digest of each token is held in the in-memory session map.
- 30-minute default idle-independent expiry; expired sessions are removed on access.
- Cookies are `HttpOnly`, `SameSite=Strict`, `Path=/`, and `Secure` when `NODE_ENV=production`.
- Credential comparisons use constant-time buffer comparison.
- Sessions are invalidated when the Node.js process restarts.

## Configure locally

1. Copy `.env.example` to `.env`.
2. Set a unique dashboard username.
3. Replace `DASHBOARD_PASSWORD` with a long random password of at least 12 characters. Do not reuse the Neon database password.
4. Add a rotated, least-privilege Neon connection string to `DATABASE_URL` only when ready to connect it.
5. Keep `.env` out of Git; it is ignored by `.gitignore`.

Run:

```bash
npm install
npm run start
```

Open `http://127.0.0.1:3000` and sign in. The app refuses to start if dashboard credentials are missing or the password is shorter than 12 characters. Database configuration is optional; without it, portfolio counts remain unavailable.

## Production boundary

- Production cookies are marked Secure. Run behind HTTPS only.
- Keep the service on localhost unless it is behind a correctly configured HTTPS reverse proxy and network controls.
- This is a single-owner credential gate, not multi-user identity management or role-based access.
- Session storage is process-local; there is no distributed session store or persistent revocation list.
- Login throttling, password reset, MFA, audit logging of authentication events, and browser-based end-to-end testing remain future hardening tasks.
- Do not expose the dashboard publicly until these controls and a deployment security review are complete.
