import test from "node:test";
import assert from "node:assert/strict";
import { validateAffiliateImportRows } from "../src/affiliate/validate-import.js";

const programId = "11111111-1111-4111-8111-111111111111";
const valid = (overrides = {}) => ({
  programId,
  externalConversionRef: "partner-ref-001",
  status: "pending",
  amount: "12.50",
  currency: "EUR",
  occurredAt: "2026-12-01T10:00:00.000Z",
  ...overrides
});

test("validates normalized rows and returns a write-free preview", () => {
  const preview = validateAffiliateImportRows([valid()], { expectedProgramId: programId });
  assert.equal(preview.counts.valid, 1);
  assert.equal(preview.counts.rejected, 0);
  assert.equal(preview.rows[0].status, "valid");
  assert.equal(preview.rows[0].normalized.amount, "12.50");
  assert.equal(preview.writePerformed, false);
});

test("rejects malformed identifiers, status, amount, currency and timestamp", () => {
  const preview = validateAffiliateImportRows([
    valid({ programId: "bad" }),
    valid({ externalConversionRef: "" }),
    valid({ status: "paid" }),
    valid({ amount: "-1" }),
    valid({ amount: "1.999" }),
    valid({ amount: "Infinity" }),
    valid({ currency: "eur" }),
    valid({ occurredAt: "yesterday" })
  ], { expectedProgramId: programId });
  assert.equal(preview.counts.rejected, 8);
  assert.ok(preview.rows.every((row) => row.status === "rejected"));
});

test("rejects rows for a different partner programme", () => {
  const preview = validateAffiliateImportRows([valid({ programId: "22222222-2222-4222-8222-222222222222" })], {
    expectedProgramId: programId
  });
  assert.equal(preview.counts.rejected, 1);
  assert.match(preview.rows[0].errors.join(" "), /program/i);
});

test("marks identical repeated external references as duplicates", () => {
  const row = valid();
  const preview = validateAffiliateImportRows([row, { ...row }], { expectedProgramId: programId });
  assert.equal(preview.counts.valid, 1);
  assert.equal(preview.counts.duplicate, 1);
  assert.equal(preview.rows[1].status, "duplicate");
});

test("quarantines every row in a conflicting external-reference group", () => {
  const preview = validateAffiliateImportRows([
    valid(), valid({ amount: "99.00" }), valid()
  ], { expectedProgramId: programId });
  assert.equal(preview.counts.quarantined, 3);
  assert.ok(preview.rows.every((row) => row.status === "quarantined"));
});

test("enforces row limit without truncating the supplied batch", () => {
  const preview = validateAffiliateImportRows([valid(), valid({ externalConversionRef: "partner-ref-002" })], {
    expectedProgramId: programId,
    maxRows: 1
  });
  assert.equal(preview.counts.rejected, 2);
  assert.ok(preview.rows.every((row) => row.status === "rejected"));
});


test("rejects unexpected fields instead of silently accepting extra partner data", () => {
  const preview = validateAffiliateImportRows([valid({ email: "customer@example.invalid" })], {
    expectedProgramId: programId
  });
  assert.equal(preview.counts.rejected, 1);
  assert.match(preview.rows[0].errors.join(" "), /unsupported fields/i);
  assert.equal(preview.rows[0].normalized, undefined);
});
