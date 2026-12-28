ALTER TABLE affiliate_import_batches
  ADD COLUMN preview_id uuid;

CREATE UNIQUE INDEX affiliate_import_batches_preview_id_key
  ON affiliate_import_batches (preview_id)
  WHERE preview_id IS NOT NULL;
