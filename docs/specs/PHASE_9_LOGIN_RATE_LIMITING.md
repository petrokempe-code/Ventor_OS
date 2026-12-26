# Phase 9 — Login abuse protection

## Objective

Reduce password-guessing risk on the owner login endpoint without adding a network dependency or exposing account-existence information.

## Scope

- Apply a bounded, in-memory sliding-window failure counter to `POST /api/login`.
- Default policy: five failed credential attempts per client address in a fifteen-minute window.
- Return HTTP 429 with a bounded `Retry-After` value after the threshold is reached.
- Reset the client counter after successful authentication.
- Keep error bodies generic; never log credentials, cookies, or submitted passwords.
- Bound the number of tracked client keys to prevent unbounded memory growth.
- Keep the limiter injectable for deterministic tests.

## Trust boundary

The limiter uses the TCP peer address from Node's request socket. It does not trust `X-Forwarded-For` or other client-controlled forwarding headers. If deployed behind a reverse proxy, proxy trust must be designed explicitly before deployment; otherwise requests may share the proxy address.

The limiter is process-local and resets on restart. It is a useful baseline for a single-instance localhost dashboard, not a substitute for shared rate limiting in a multi-instance deployment. Distributed rate limiting, MFA, persistent sessions, and multi-user RBAC remain separate security work.

## Acceptance criteria

- Requests below the threshold can authenticate normally.
- The threshold is enforced with HTTP 429 and `Retry-After`.
- Successful authentication clears the corresponding failure window.
- Expired failures stop counting.
- Invalid client keys and invalid limiter configuration are handled safely.
- CI runs unit and endpoint regression tests.

## Operational boundary

No production exposure, account lockout outside the process, secret rotation, database operation, or deployment is part of this phase.
