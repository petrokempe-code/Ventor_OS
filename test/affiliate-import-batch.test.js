import test from "node:test";
import assert from "node:assert/strict";
import { importAffiliateBatch } from "../src/affiliate/import-batch.js";

const PROGRAM = "11111111-1111-4111-8111-111111111111";
const OFFER = "22222222-2222-4222-8222-222222222222";
const metadata = {
  programId: PROGRAM,
  adapterKey: "partner-csv",
  adapterVersion: "1.0.0",
  sourceChecksum: "a".repeat(64),
  sourceLabel: "Partner report 2026-12",
  actorId: "admin:42"
};
const row = (ref = "conversion-1", amount = "12.50") => ({
  rowNumber: 1,
  status: "valid",
  normalized: {
    programId: PROGRAM,
    externalConversionRef: ref,
    status: "pending",
    amount,
    currency: "EUR",
    occurredAt: "2026-12-01T10:00:00.000Z",
    offerId: OFFER
  }
});

function makePool({ existing = [], failOn = null } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      const compact = sql.replace(/\s+/g, " ").trim();
      calls.push({ sql: compact, params });
      if (compact === failOn) throw new Error("simulated database failure");
      if (compact === "SELECT id, status FROM affiliate_programs WHERE id = $1 FOR UPDATE") {
        return { rows: [{ id: PROGRAM, status: "approved" }], rowCount: 1 };
      }
      if (compact.startsWith("SELECT id, program_id FROM affiliate_offers")) {
        return { rows: [{ id: OFFER, program_id: PROGRAM }], rowCount: 1 };
      }
      if (compact.startsWith("INSERT INTO affiliate_import_batches")) {
        return { rows: [{ id: "33333333-3333-4333-8333-333333333333" }], rowCount: 1 };
      }
      if (compact.startsWith("INSERT INTO affiliate_conversions")) {
        const [programId, offerId, ref, status, amount, currency, occurredAt] = params;
        const found = existing.find((item) => item.external_conversion_ref === ref);
        if (found) return { rows: [], rowCount: 0 };
        return { rows: [{ id: 77, program_id: programId, offer_id: offerId, external_conversion_ref: ref, status, commission_amount: amount, commission_currency: currency, occurred_at: occurredAt }], rowCount: 1 };
      }
      if (compact.startsWith("SELECT id, status, commission_amount")) {
        const found = existing.find((item) => item.external_conversion_ref === params[1]);
        return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
      }
      if (compact.startsWith("INSERT INTO affiliate_conversion_events")) return { rows: [], rowCount: 1 };
      if (compact.startsWith("UPDATE affiliate_import_batches")) return { rows: [], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() { calls.push({ sql: "RELEASE", params: [] }); }
  };
  return {
    calls,
    async connect() { calls.push({ sql: "CONNECT", params: [] }); return client; }
  };
}

test("affiliate batch atomically inserts conversion, audit event, and final batch counters", async () => {
  const pool = makePool();
  const previewId = "33333333-3333-4333-8333-333333333333";
  const result = await importAffiliateBatch({ pool, ...metadata, previewId, rows: [row()] });

  const batchInsert = pool.calls.find((call) => call.sql.startsWith("INSERT INTO affiliate_import_batches"));
  assert.equal(batchInsert.params[6], previewId);
  assert.deepEqual(result.counts, { inserted: 1, updated: 0, duplicate: 0, quarantined: 0, rejected: 0 });
  assert.equal(result.writePerformed, true);
  const sql = pool.calls.map((call) => call.sql);
  assert.ok(sql.indexOf("BEGIN") < sql.findIndex((value) => value.startsWith("INSERT INTO affiliate_import_batches")));
  assert.ok(sql.findIndex((value) => value.startsWith("INSERT INTO affiliate_conversions")) < sql.findIndex((value) => value.startsWith("INSERT INTO affiliate_conversion_events")));
  assert.ok(sql.findIndex((value) => value.startsWith("INSERT INTO affiliate_conversion_events")) < sql.findIndex((value) => value.startsWith("UPDATE affiliate_import_batches")));
  assert.ok(sql.includes("COMMIT"));
});

test("affiliate batch treats an identical existing conversion as duplicate without writing an audit event", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "pending",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [row()] });

  assert.equal(result.counts.duplicate, 1);
  assert.equal(pool.calls.some((call) => call.sql.startsWith("INSERT INTO affiliate_conversion_events")), false);
});

test("affiliate batch quarantines an existing external reference with conflicting values", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "approved",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [row()] });

  assert.equal(result.counts.quarantined, 1);
  assert.equal(pool.calls.some((call) => call.sql.startsWith("INSERT INTO affiliate_conversion_events")), false);
});

test("affiliate batch rolls back all writes if audit event insertion fails", async () => {
  const pool = makePool({ failOn: "INSERT INTO affiliate_conversion_events (conversion_id, batch_id, row_number, event_key, previous_status, new_status, previous_amount, new_amount, previous_currency, new_currency, actor_id) VALUES ($1, $2, $3, $4, NULL, $5, NULL, $6, NULL, $7, $8)" });

  await assert.rejects(importAffiliateBatch({ pool, ...metadata, rows: [row()] }), /simulated database failure/);
  const sql = pool.calls.map((call) => call.sql);
  assert.ok(sql.includes("ROLLBACK"));
  assert.ok(!sql.includes("COMMIT"));
});

test("affiliate batch refuses unapproved partner programs", async () => {
  const pool = makePool();
  const programQuery = pool.connect;
  pool.connect = async () => {
    const client = await programQuery.call(pool);
    const original = client.query;
    client.query = async (sql, params) => {
      if (sql.replace(/\s+/g, " ").trim() === "SELECT id, status FROM affiliate_programs WHERE id = $1 FOR UPDATE") {
        pool.calls.push({ sql: "PROGRAM_PENDING", params });
        return { rows: [{ id: PROGRAM, status: "pending" }], rowCount: 1 };
      }
      return original.call(client, sql, params);
    };
    return client;
  };

  await assert.rejects(importAffiliateBatch({ pool, ...metadata, rows: [row()] }), /not approved/);
  assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
});

test("affiliate batch rejects unknown preview statuses before opening a database connection", async () => {
  const pool = makePool();
  await assert.rejects(
    importAffiliateBatch({ pool, ...metadata, rows: [{ ...row(), status: "untrusted-status" }] }),
    /unsupported preview status/
  );
  assert.equal(pool.calls.length, 0);
});

test("affiliate batch advances pending conversion to approved and audits previous and new values", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "pending",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const approved = row();
  approved.normalized.status = "approved";
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [approved] });

  assert.equal(result.counts.updated, 1);
  assert.equal(result.counts.quarantined, 0);
  const update = pool.calls.find((call) => call.sql.startsWith("UPDATE affiliate_conversions"));
  assert.ok(update, "conversion state should be updated");
  const event = pool.calls.find((call) => call.sql.startsWith("INSERT INTO affiliate_conversion_events"));
  assert.ok(event, "state transition should be audited");
  assert.deepEqual(event.params.slice(4, 7), ["pending", "approved", "12.50"]);
});

test("affiliate batch refuses terminal status reversal and quarantines it", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "rejected",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const pending = row();
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [pending] });

  assert.equal(result.counts.quarantined, 1);
  assert.equal(result.counts.updated, 0);
  assert.equal(pool.calls.some((call) => call.sql.startsWith("UPDATE affiliate_conversions")), false);
});

test("affiliate batch permits approved to cancelled with an audit event", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "approved",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const cancelled = row();
  cancelled.normalized.status = "cancelled";
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [cancelled] });

  assert.equal(result.counts.updated, 1);
  const event = pool.calls.find((call) => call.sql.startsWith("INSERT INTO affiliate_conversion_events"));
  assert.ok(event);
  assert.deepEqual(event.params.slice(4, 7), ["approved", "cancelled", "12.50"]);
});

test("affiliate batch rejects unsafe source labels before opening a database connection", async () => {
  const pool = makePool();
  await assert.rejects(
    importAffiliateBatch({ pool, ...metadata, sourceLabel: "../private/customer-export.csv", rows: [] }),
    /sanitized label/
  );
  assert.equal(pool.calls.length, 0);
});

test("affiliate batch requires an explicit timezone on normalized occurrence timestamps", async () => {
  const pool = makePool();
  const invalid = row();
  invalid.normalized.occurredAt = "2026-12-01T10:00:00";
  await assert.rejects(
    importAffiliateBatch({ pool, ...metadata, rows: [invalid] }),
    /normalized valid conversion/
  );
  assert.equal(pool.calls.length, 0);
});


test("affiliate batch quarantines an approved cancellation that also changes commission values", async () => {
  const existing = [{
    id: 55, external_conversion_ref: "conversion-1", status: "approved",
    commission_amount: "12.50", commission_currency: "EUR", offer_id: OFFER,
    occurred_at: "2026-12-01T10:00:00.000Z"
  }];
  const pool = makePool({ existing });
  const cancelled = row("conversion-1", "99.00");
  cancelled.normalized.status = "cancelled";
  const result = await importAffiliateBatch({ pool, ...metadata, rows: [cancelled] });

  assert.equal(result.counts.quarantined, 1);
  assert.equal(result.counts.updated, 0);
  assert.equal(pool.calls.some((call) => call.sql.startsWith("UPDATE affiliate_conversions")), false);
});


test("affiliate batch rejects malformed preview IDs before opening a database connection", async () => {
  const pool = makePool();
  await assert.rejects(
    importAffiliateBatch({ pool, ...metadata, previewId: "not-a-uuid", rows: [] }),
    /previewId must be a UUID/
  );
  assert.equal(pool.calls.length, 0);
});
