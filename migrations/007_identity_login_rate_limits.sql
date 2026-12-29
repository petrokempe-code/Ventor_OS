-- Phase 10G: shared PostgreSQL-backed login rate-limit buckets.
-- Draft migration: intentionally excluded from scripts/migrate.mjs pending review.

CREATE TABLE IF NOT EXISTS identity_login_rate_limits (
  bucket_hash char(64) PRIMARY KEY CHECK (bucket_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL,
  failure_count integer NOT NULL CHECK (failure_count >= 0),
  updated_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS identity_login_rate_limits_updated_at_idx
  ON identity_login_rate_limits(updated_at);
