-- Enforce the append-only contract for affiliate conversion audit events.
-- This migration changes schema only; it does not apply or import partner data.

CREATE OR REPLACE FUNCTION prevent_affiliate_conversion_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'affiliate_conversion_events is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS affiliate_conversion_events_no_row_mutation
  ON affiliate_conversion_events;
CREATE TRIGGER affiliate_conversion_events_no_row_mutation
  BEFORE UPDATE OR DELETE ON affiliate_conversion_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_affiliate_conversion_event_mutation();

DROP TRIGGER IF EXISTS affiliate_conversion_events_no_truncate
  ON affiliate_conversion_events;
CREATE TRIGGER affiliate_conversion_events_no_truncate
  BEFORE TRUNCATE ON affiliate_conversion_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_affiliate_conversion_event_mutation();
