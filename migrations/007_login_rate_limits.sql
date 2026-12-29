CREATE TABLE IF NOT EXISTS login_rate_limits (
  key_hash char(64) PRIMARY KEY CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  failures integer NOT NULL CHECK (failures > 0),
  window_started_at timestamptz NOT NULL,
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (blocked_until IS NULL OR blocked_until >= window_started_at)
);

CREATE INDEX IF NOT EXISTS login_rate_limits_updated_at_idx
  ON login_rate_limits(updated_at);
