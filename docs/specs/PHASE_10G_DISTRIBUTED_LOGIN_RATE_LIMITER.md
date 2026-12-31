# Phase 10G — Distributed login rate limiting

## Design

A PostgreSQL-backed rate limiter stores a SHA-256 digest of the supplied bucket key, never the raw IP/client key. Failed attempts are updated atomically with an upsert, so multiple application instances share the same threshold.

## Current implementation boundary

- Migration 007 is a draft and is intentionally not wired into the production migration runner.
- The limiter is covered by a PostgreSQL integration test using a disposable CI schema.
- The current HTTP identity route still needs an async limiter integration before this can replace the process-local development limiter.
- Production remains blocked until migration review, deployment topology, trusted-proxy policy, cleanup/retention, and monitoring are approved.

## Data minimization

Only a SHA-256 bucket digest, failure count, and timestamps are stored. No raw IP address, email address, user-agent, or request body is persisted.
