-- Affiliate Savings Engine: partner registry and privacy-minimised revenue attribution.
-- This migration is opt-in via: npm run migrate -- --apply
-- No customer identity, IP address, bank data, or raw user-agent is stored.

CREATE TABLE IF NOT EXISTS affiliate_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  category text NOT NULL CHECK (category IN ('energy', 'broadband', 'mobile', 'cashback', 'other')),
  country_code char(2) NOT NULL DEFAULT 'DE' CHECK (country_code ~ '^[A-Z]{2}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paused', 'rejected')),
  application_url text,
  terms_url text,
  permitted_traffic_sources jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(permitted_traffic_sources) = 'array'),
  commission_model text CHECK (commission_model IN ('lead', 'sale', 'click', 'fixed', 'variable')),
  commission_amount numeric(12,2) CHECK (commission_amount IS NULL OR commission_amount >= 0),
  commission_currency char(3) CHECK (commission_currency IS NULL OR commission_currency ~ '^[A-Z]{3}$'),
  commission_notes text NOT NULL DEFAULT '',
  terms_checked_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, country_code),
  CHECK (status <> 'approved' OR approved_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS affiliate_programs_status_category_idx
  ON affiliate_programs(status, category);

CREATE TABLE IF NOT EXISTS affiliate_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES affiliate_programs(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  vertical text NOT NULL CHECK (vertical IN ('strom', 'gas', 'dsl', 'mobilfunk', 'cashback', 'other')),
  destination_url text,
  disclosure_text text NOT NULL DEFAULT 'Werbelink: Bei einem qualifizierten Abschluss können wir eine Provision erhalten.',
  published boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT false,
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR (published AND destination_url IS NOT NULL)),
  CHECK (NOT published OR last_verified_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS affiliate_offers_program_vertical_idx
  ON affiliate_offers(program_id, vertical);

CREATE TABLE IF NOT EXISTS affiliate_click_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL REFERENCES affiliate_offers(id) ON DELETE RESTRICT,
  click_ref uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  page_path text NOT NULL CHECK (page_path LIKE '/%'),
  source_channel text NOT NULL DEFAULT 'website' CHECK (source_channel IN ('website', 'organic_social', 'newsletter', 'other')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS affiliate_click_events_offer_time_idx
  ON affiliate_click_events(offer_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS affiliate_conversions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  program_id uuid NOT NULL REFERENCES affiliate_programs(id) ON DELETE RESTRICT,
  offer_id uuid REFERENCES affiliate_offers(id) ON DELETE RESTRICT,
  external_conversion_ref text NOT NULL CHECK (length(trim(external_conversion_ref)) > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  commission_amount numeric(12,2) NOT NULL CHECK (commission_amount >= 0),
  commission_currency char(3) NOT NULL CHECK (commission_currency ~ '^[A-Z]{3}$'),
  occurred_at timestamptz,
  reported_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  import_batch_ref text,
  UNIQUE (program_id, external_conversion_ref),
  CHECK (
    (status = 'pending' AND decided_at IS NULL)
    OR (status <> 'pending' AND decided_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS affiliate_conversions_status_reported_idx
  ON affiliate_conversions(status, reported_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_conversions_program_decided_idx
  ON affiliate_conversions(program_id, decided_at DESC);
