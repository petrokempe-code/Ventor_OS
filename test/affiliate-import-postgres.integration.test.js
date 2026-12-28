import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { importAffiliateBatch } from "../src/affiliate/import-batch.js";

const databaseUrl = process.env.TEST_DATABASE_URL;

test("PostgreSQL persists affiliate imports atomically and enforces the immutable audit ledger", {
  skip: !databaseUrl && !process.env.CI
}, async () => {
  assert.ok(databaseUrl, "TEST_DATABASE_URL must point to the disposable CI PostgreSQL service");

  const admin = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `affiliate_it_${randomBytes(8).toString("hex")}`;
  let scoped;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({
      connectionString: databaseUrl,
      max: 2,
      options: `-c search_path=${schema},public`
    });

    for (const file of [
      "001_initial_schema.sql",
      "003_affiliate_revenue.sql",
      "004_affiliate_import_audit.sql",
      "005_affiliate_audit_immutability.sql",
      "006_affiliate_preview_commit_idempotency.sql"
    ]) {
      const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8");
      await scoped.query(sql);
    }

    const programResult = await scoped.query(
      "INSERT INTO affiliate_programs (name, category, status, approved_at) VALUES ('Integration Partner', 'energy', 'approved', now()) RETURNING id"
    );
    const programId = programResult.rows[0].id;
    const offerResult = await scoped.query(
      "INSERT INTO affiliate_offers (program_id, slug, title, vertical) VALUES ($1, 'integration-offer', 'Integration Offer', 'strom') RETURNING id",
      [programId]
    );
    const offerId = offerResult.rows[0].id;
    const metadata = {
      pool: scoped,
      programId,
      adapterKey: "integration-test",
      adapterVersion: "1.0.0",
      sourceChecksum: "a".repeat(64),
      sourceLabel: "CI integration fixture",
      actorId: "ci:test",
      previewId: "33333333-3333-4333-8333-333333333333"
    };
    const normalized = {
      programId,
      externalConversionRef: "ci-conversion-001",
      status: "pending",
      amount: "12.50",
      currency: "EUR",
      occurredAt: "2026-12-01T10:00:00.000Z",
      offerId
    };

    const inserted = await importAffiliateBatch({
      ...metadata,
      rows: [{ rowNumber: 1, status: "valid", normalized }]
    });
    assert.deepEqual(inserted.counts, {
      inserted: 1, updated: 0, duplicate: 0, quarantined: 0, rejected: 0
    });
    await assert.rejects(
      importAffiliateBatch({ ...metadata, rows: [{ rowNumber: 1, status: "duplicate" }] }),
      (error) => error?.code === "23505" && error?.constraint === "affiliate_import_batches_preview_id_key"
    );

    const approved = await importAffiliateBatch({
      ...metadata,
      previewId: null,
      sourceChecksum: "b".repeat(64),
      rows: [{
        rowNumber: 1,
        status: "valid",
        normalized: { ...normalized, status: "approved" }
      }]
    });
    assert.equal(approved.counts.updated, 1);

    const conversion = await scoped.query(
      "SELECT status, commission_amount::text AS amount FROM affiliate_conversions WHERE program_id = $1 AND external_conversion_ref = $2",
      [programId, normalized.externalConversionRef]
    );
    assert.deepEqual(conversion.rows, [{ status: "approved", amount: "12.50" }]);

    const events = await scoped.query(
      "SELECT previous_status, new_status FROM affiliate_conversion_events ORDER BY id"
    );
    assert.deepEqual(events.rows, [
      { previous_status: null, new_status: "pending" },
      { previous_status: "pending", new_status: "approved" }
    ]);

    const eventId = (await scoped.query("SELECT id FROM affiliate_conversion_events ORDER BY id LIMIT 1")).rows[0].id;
    await assert.rejects(
      scoped.query("UPDATE affiliate_conversion_events SET new_status = 'rejected' WHERE id = $1", [eventId]),
      /append-only/
    );
    await assert.rejects(
      scoped.query("DELETE FROM affiliate_conversion_events WHERE id = $1", [eventId]),
      /append-only/
    );
    await assert.rejects(
      scoped.query("TRUNCATE affiliate_conversion_events"),
      /append-only/
    );
  } finally {
    if (scoped) await scoped.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
