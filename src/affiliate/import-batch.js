import { runAffiliateImportTransaction } from "./import-transaction.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHECKSUM = /^[a-f0-9]{64}$/;

function requireText(value, field, max = 160) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new TypeError(`${field} must be a non-empty string of at most ${max} characters`);
  }
  return value.trim();
}

function sameConversion(existing, row) {
  return String(existing.status) === row.status
    && Number(existing.commission_amount).toFixed(2) === row.amount
    && String(existing.commission_currency).trim() === row.currency
    && (existing.offer_id ?? null) === (row.offerId ?? null)
    && (existing.occurred_at == null ? null : new Date(existing.occurred_at).toISOString()) === row.occurredAt;
}

function isAllowedTransition(previous, next) {
  if (previous === "pending") return ["pending", "approved", "rejected", "cancelled"].includes(next);
  if (previous === "approved") return next === "cancelled";
  return false;
}

/**
 * Imports only rows already marked valid by the write-free validator.
 * Conversion, audit event, and batch counters share one PostgreSQL transaction.
 * Existing references are never overwritten: exact matches are duplicates,
 * conflicting matches are quarantined for manual reconciliation.
 */
export async function importAffiliateBatch({
  pool, programId, adapterKey, adapterVersion, sourceChecksum,
  sourceLabel, actorId, rows
}) {
  if (!UUID.test(programId ?? "")) throw new TypeError("programId must be a UUID");
  if (!Array.isArray(rows) || rows.length > 500) throw new TypeError("rows must be an array of at most 500 rows");
  if (!CHECKSUM.test(sourceChecksum ?? "")) throw new TypeError("sourceChecksum must be a lowercase SHA-256 checksum");

  const metadata = {
    adapterKey: requireText(adapterKey, "adapterKey", 80),
    adapterVersion: requireText(adapterVersion, "adapterVersion", 40),
    sourceLabel: requireText(sourceLabel, "sourceLabel", 160),
    actorId: requireText(actorId, "actorId", 120)
  };
  if (!/^[a-zA-Z0-9._ -]{1,160}$/.test(metadata.sourceLabel)) {
    throw new TypeError("sourceLabel must be a sanitized label without personal data or path separators");
  }
  if (!Array.isArray(rows) || rows.length > 500) throw new TypeError("rows must be an array of at most 500 rows");
  const unusedGuard = null;
  const seenRowNumbers = new Set();
  const prepared = rows.map((item, index) => {
    if (!item || !Number.isInteger(item.rowNumber) || item.rowNumber < 1) {
      throw new TypeError(`rows[${index}].rowNumber must be a positive integer`);
    }
    if (seenRowNumbers.has(item.rowNumber)) {
      throw new TypeError(`rows[${index}].rowNumber must be unique`);
    }
    seenRowNumbers.add(item.rowNumber);
    if (!["valid", "duplicate", "quarantined", "rejected"].includes(item.status)) {
      throw new TypeError(`rows[${index}] has an unsupported preview status`);
    }
    if (item.status !== "valid") return { rowNumber: item.rowNumber, status: item.status };
    const row = item.normalized;
    if (!row || row.programId !== programId || typeof row.externalConversionRef !== "string"
      || !row.externalConversionRef.trim() || row.externalConversionRef.length > 200
      || !["pending", "approved", "rejected", "cancelled"].includes(row.status)
      || !/^\\d{1,10}\\.\\d{2}$/.test(row.amount)
      || !/^[A-Z]{3}$/.test(row.currency)
      || !Number.isFinite(Date.parse(row.occurredAt))
      || (row.offerId != null && !UUID.test(row.offerId))) {
      throw new TypeError(`rows[${index}] is not a normalized valid conversion`);
    }
    return { rowNumber: item.rowNumber, status: "valid", normalized: row };
  });

  return runAffiliateImportTransaction(pool, async (client) => {
    const program = await client.query(
      "SELECT id, status FROM affiliate_programs WHERE id = $1 FOR UPDATE",
      [programId]
    );
    if (!program.rows[0] || program.rows[0].status !== "approved") {
      throw new Error("Affiliate programme is not approved");
    }

    const counts = { inserted: 0, updated: 0, duplicate: 0, quarantined: 0, rejected: 0 };
    for (const item of prepared) {
      if (item.status === "rejected") { counts.rejected += 1; continue; }
      if (item.status === "quarantined") { counts.quarantined += 1; continue; }
      if (item.status === "duplicate") { counts.duplicate += 1; continue; }
    }

    const batch = await client.query(
      "INSERT INTO affiliate_import_batches (program_id, adapter_key, adapter_version, source_checksum, source_label, actor_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [programId, metadata.adapterKey, metadata.adapterVersion, sourceChecksum, metadata.sourceLabel, metadata.actorId]
    );
    const batchId = batch.rows[0]?.id;
    if (!batchId) throw new Error("Affiliate import batch could not be created");

    for (const item of prepared) {
      if (item.status !== "valid") continue;
      const row = item.normalized;

      if (row.offerId) {
        const offer = await client.query(
          "SELECT id, program_id FROM affiliate_offers WHERE id = $1 FOR SHARE",
          [row.offerId]
        );
        if (!offer.rows[0] || offer.rows[0].program_id !== programId) {
          counts.rejected += 1;
          continue;
        }
      }

      const inserted = await client.query(
        "INSERT INTO affiliate_conversions (program_id, offer_id, external_conversion_ref, status, commission_amount, commission_currency, occurred_at, decided_at, import_batch_ref) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $4 = 'pending' THEN NULL ELSE now() END, $8) ON CONFLICT (program_id, external_conversion_ref) DO NOTHING RETURNING id, program_id, offer_id, external_conversion_ref, status, commission_amount, commission_currency, occurred_at",
        [programId, row.offerId ?? null, row.externalConversionRef, row.status, row.amount, row.currency, row.occurredAt, batchId]
      );

      if (!inserted.rows[0]) {
        const existing = await client.query(
          "SELECT id, status, commission_amount, commission_currency, offer_id, occurred_at FROM affiliate_conversions WHERE program_id = $1 AND external_conversion_ref = $2 FOR UPDATE",
          [programId, row.externalConversionRef]
        );
        const current = existing.rows[0];
        if (!current) {
          counts.quarantined += 1;
          continue;
        }
        if (sameConversion(current, row)) {
          counts.duplicate += 1;
          continue;
        }
        if (!isAllowedTransition(current.status, row.status)) {
          counts.quarantined += 1;
          continue;
        }

        await client.query(
          "UPDATE affiliate_conversions SET status = $1, commission_amount = $2, commission_currency = $3, offer_id = $4, occurred_at = $5, decided_at = CASE WHEN $1 = 'pending' THEN NULL ELSE now() END, import_batch_ref = $6 WHERE id = $7",
          [row.status, row.amount, row.currency, row.offerId ?? null, row.occurredAt, batchId, current.id]
        );
        await client.query(
          "INSERT INTO affiliate_conversion_events (conversion_id, batch_id, row_number, event_key, previous_status, new_status, previous_amount, new_amount, previous_currency, new_currency, actor_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
          [current.id, batchId, item.rowNumber, `${batchId}:${item.rowNumber}`, current.status, row.status, current.commission_amount, row.amount, current.commission_currency, row.currency, metadata.actorId]
        );
        counts.updated += 1;
        continue;
      }

      const conversion = inserted.rows[0];
      await client.query(
        "INSERT INTO affiliate_conversion_events (conversion_id, batch_id, row_number, event_key, previous_status, new_status, previous_amount, new_amount, previous_currency, new_currency, actor_id) VALUES ($1, $2, $3, $4, NULL, $5, NULL, $6, NULL, $7, $8)",
        [conversion.id, batchId, item.rowNumber, `${batchId}:${item.rowNumber}`, row.status, row.amount, row.currency, metadata.actorId]
      );
      counts.inserted += 1;
    }

    await client.query(
      "UPDATE affiliate_import_batches SET inserted_rows = $1, updated_rows = $2, duplicate_rows = $3, quarantined_rows = $4, rejected_rows = $5 WHERE id = $6",
      [counts.inserted, counts.updated, counts.duplicate, counts.quarantined, counts.rejected, batchId]
    );

    return { batchId, counts, writePerformed: true };
  });
}
  };

  const seenRowNumbers = new Set();
  const prepared = rows.map((item, index) => {
    if (!item || !Number.isInteger(item.rowNumber) || item.rowNumber < 1) {
      throw new TypeError(`rows[${index}].rowNumber must be a positive integer`);
    }
    if (seenRowNumbers.has(item.rowNumber)) {
      throw new TypeError(`rows[${index}].rowNumber must be unique`);
    }
    seenRowNumbers.add(item.rowNumber);
    if (!["valid", "duplicate", "quarantined", "rejected"].includes(item.status)) {
      throw new TypeError(`rows[${index}] has an unsupported preview status`);
    }
    if (item.status !== "valid") return { rowNumber: item.rowNumber, status: item.status };
    const row = item.normalized;
    if (!row || row.programId !== programId || !row.externalConversionRef
      || !["pending", "approved", "rejected", "cancelled"].includes(row.status)
      || !/^\d{1,10}\.\d{2}$/.test(row.amount)
      || !/^[A-Z]{3}$/.test(row.currency)
      || !Number.isFinite(Date.parse(row.occurredAt))
      || (row.offerId != null && !UUID.test(row.offerId))) {
      throw new TypeError(`rows[${index}] is not a normalized valid conversion`);
    }
    return { rowNumber: item.rowNumber, status: "valid", normalized: row };
  });

  return runAffiliateImportTransaction(pool, async (client) => {
    const program = await client.query(
      "SELECT id, status FROM affiliate_programs WHERE id = $1 FOR UPDATE",
      [programId]
    );
    if (!program.rows[0] || program.rows[0].status !== "approved") {
      throw new Error("Affiliate programme is not approved");
    }

    const counts = { inserted: 0, updated: 0, duplicate: 0, quarantined: 0, rejected: 0 };
    for (const item of prepared) {
      if (item.status === "rejected") { counts.rejected += 1; continue; }
      if (item.status === "quarantined") { counts.quarantined += 1; continue; }
      if (item.status === "duplicate") { counts.duplicate += 1; continue; }
    }

    const batch = await client.query(
      "INSERT INTO affiliate_import_batches (program_id, adapter_key, adapter_version, source_checksum, source_label, actor_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [programId, metadata.adapterKey, metadata.adapterVersion, sourceChecksum, metadata.sourceLabel, metadata.actorId]
    );
    const batchId = batch.rows[0]?.id;
    if (!batchId) throw new Error("Affiliate import batch could not be created");

    for (const item of prepared) {
      if (item.status !== "valid") continue;
      const row = item.normalized;

      if (row.offerId) {
        const offer = await client.query(
          "SELECT id, program_id FROM affiliate_offers WHERE id = $1 FOR SHARE",
          [row.offerId]
        );
        if (!offer.rows[0] || offer.rows[0].program_id !== programId) {
          counts.rejected += 1;
          continue;
        }
      }

      const inserted = await client.query(
        "INSERT INTO affiliate_conversions (program_id, offer_id, external_conversion_ref, status, commission_amount, commission_currency, occurred_at, decided_at, import_batch_ref) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $4 = 'pending' THEN NULL ELSE now() END, $8) ON CONFLICT (program_id, external_conversion_ref) DO NOTHING RETURNING id, program_id, offer_id, external_conversion_ref, status, commission_amount, commission_currency, occurred_at",
        [programId, row.offerId ?? null, row.externalConversionRef, row.status, row.amount, row.currency, row.occurredAt, batchId]
      );

      if (!inserted.rows[0]) {
        const existing = await client.query(
          "SELECT id, status, commission_amount, commission_currency, offer_id, occurred_at FROM affiliate_conversions WHERE program_id = $1 AND external_conversion_ref = $2 FOR UPDATE",
          [programId, row.externalConversionRef]
        );
        if (existing.rows[0] && sameConversion(existing.rows[0], row)) counts.duplicate += 1;
        else counts.quarantined += 1;
        continue;
      }

      const conversion = inserted.rows[0];
      await client.query(
        "INSERT INTO affiliate_conversion_events (conversion_id, batch_id, row_number, event_key, previous_status, new_status, previous_amount, new_amount, previous_currency, new_currency, actor_id) VALUES ($1, $2, $3, $4, NULL, $5, NULL, $6, NULL, $7, $8)",
        [conversion.id, batchId, item.rowNumber, `${batchId}:${item.rowNumber}`, row.status, row.amount, row.currency, metadata.actorId]
      );
      counts.inserted += 1;
    }

    await client.query(
      "UPDATE affiliate_import_batches SET inserted_rows = $1, updated_rows = $2, duplicate_rows = $3, quarantined_rows = $4, rejected_rows = $5 WHERE id = $6",
      [counts.inserted, counts.updated, counts.duplicate, counts.quarantined, counts.rejected, batchId]
    );

    return { batchId, counts, writePerformed: true };
  });
}
