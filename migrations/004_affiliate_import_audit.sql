-- Auditable partner report imports. This migration adds schema only;
-- it does not enable or execute live partner imports.
CREATE TABLE IF NOT EXISTS affiliate_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES affiliate_programs(id) ON DELETE RESTRICT,
  adapter_key text NOT NULL CHECK (length(trim(adapter_key)) > 0),
  adapter_version text NOT NULL CHECK (length(trim(adapter_version)) > 0),
  source_checksum char(64) NOT NULL CHECK (source_checksum ~ '^[a-f0-9]{64}$'),
  source_label text NOT NULL CHECK (length(trim(source_label)) > 0 AND length(source_label) <= 160),
  inserted_rows integer NOT NULL DEFAULT 0 CHECK (inserted_rows >= 0),
  updated_rows integer NOT NULL DEFAULT 0 CHECK (updated_rows >= 0),
  duplicate_rows integer NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  quarantined_rows integer NOT NULL DEFAULT 0 CHECK (quarantined_rows >= 0),
  rejected_rows integer NOT NULL DEFAULT 0 CHECK (rejected_rows >= 0),
  actor_id text NOT NULL CHECK (length(trim(actor_id)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS affiliate_import_batches_program_time_idx
  ON affiliate_import_batches(program_id, created_at DESC);

CREATE TABLE IF NOT EXISTS affiliate_conversion_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversion_id bigint NOT NULL REFERENCES affiliate_conversions(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES affiliate_import_batches(id) ON DELETE RESTRICT,
  row_number integer NOT NULL CHECK (row_number > 0),
  event_key text NOT NULL CHECK (length(trim(event_key)) > 0),
  previous_status text CHECK (previous_status IN ('pending', 'approved', 'rejected', 'cancelled')),
  new_status text NOT NULL CHECK (new_status IN ('pending', 'approved', 'rejected', 'cancelled')),
  previous_amount numeric(12,2) CHECK (previous_amount IS NULL OR previous_amount >= 0),
  new_amount numeric(12,2) NOT NULL CHECK (new_amount >= 0),
  previous_currency char(3) CHECK (previous_currency IS NULL OR previous_currency ~ '^[A-Z]{3}$'),
  new_currency char(3) NOT NULL CHECK (new_currency ~ '^[A-Z]{3}$'),
  actor_id text NOT NULL CHECK (length(trim(actor_id)) > 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, row_number),
  UNIQUE (event_key)
);

CREATE INDEX IF NOT EXISTS affiliate_conversion_events_conversion_time_idx
  ON affiliate_conversion_events(conversion_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_conversion_events_batch_idx
  ON affiliate_conversion_events(batch_id);
