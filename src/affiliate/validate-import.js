const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["pending", "approved", "rejected", "cancelled"]);
const ALLOWED_FIELDS = new Set(["programId", "externalConversionRef", "status", "amount", "currency", "offerId", "occurredAt"]);
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function normalizeRow(input, expectedProgramId) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { errors: ["row must be an object"] };
  const unknownFields = Object.keys(input).filter((key) => !ALLOWED_FIELDS.has(key));
  if (unknownFields.length) errors.push("row contains unsupported fields: " + unknownFields.join(", "));
  const programId = typeof input.programId === "string" ? input.programId.trim() : "";
  const externalConversionRef = typeof input.externalConversionRef === "string" ? input.externalConversionRef.trim() : "";
  const status = typeof input.status === "string" ? input.status.trim().toLowerCase() : "";
  const rawAmount = typeof input.amount === "number" && Number.isFinite(input.amount) ? String(input.amount) : typeof input.amount === "string" ? input.amount.trim() : "";
  const currency = typeof input.currency === "string" ? input.currency.trim() : "";
  const occurredAt = typeof input.occurredAt === "string" ? input.occurredAt.trim() : "";
  const offerId = input.offerId == null || input.offerId === "" ? null : typeof input.offerId === "string" ? input.offerId.trim() : "";

  if (!UUID_PATTERN.test(programId)) errors.push("programId must be a UUID");
  else if (programId.toLowerCase() !== expectedProgramId.toLowerCase()) errors.push("programId does not match the selected programme");
  if (!externalConversionRef || externalConversionRef.length > 200) errors.push("externalConversionRef is required and must be at most 200 characters");
  if (!STATUSES.has(status)) errors.push("status is not supported");
  if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(rawAmount)) errors.push("amount must be a non-negative decimal with at most two places");
  if (!/^[A-Z]{3}$/.test(currency)) errors.push("currency must be a three-letter uppercase code");
  if (!ISO_TIMESTAMP.test(occurredAt) || !Number.isFinite(Date.parse(occurredAt))) errors.push("occurredAt must be an ISO 8601 timestamp with timezone");
  if (offerId !== null && !UUID_PATTERN.test(offerId)) errors.push("offerId must be a UUID when supplied");

  if (errors.length) return { errors };
  const [whole, fraction = ""] = rawAmount.split(".");
  return {
    errors,
    normalized: {
      programId, externalConversionRef, status,
      amount: whole + "." + fraction.padEnd(2, "0"),
      currency, occurredAt: new Date(occurredAt).toISOString(),
      ...(offerId ? { offerId } : {})
    }
  };
}

/** Builds a deterministic, write-free preview. Offer/program ownership must be checked against the database before import. */
export function validateAffiliateImportRows(rows, { expectedProgramId, maxRows = 10000 } = {}) {
  if (!UUID_PATTERN.test(expectedProgramId ?? "")) throw new TypeError("expectedProgramId must be a UUID");
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 10000) throw new TypeError("maxRows must be an integer between 1 and 10000");
  if (!Array.isArray(rows)) throw new TypeError("rows must be an array");

  if (rows.length > maxRows) {
    const rejectedRows = rows.map((_, index) => ({ rowNumber: index + 1, status: "rejected", errors: ["batch exceeds the maximum of " + maxRows + " rows"] }));
    return { writePerformed: false, counts: { total: rows.length, valid: 0, duplicate: 0, quarantined: 0, rejected: rows.length }, rows: rejectedRows };
  }

  const results = rows.map((row, index) => {
    const result = normalizeRow(row, expectedProgramId);
    return { rowNumber: index + 1, status: result.errors.length ? "rejected" : "valid", errors: result.errors, ...(result.normalized ? { normalized: result.normalized } : {}) };
  });
  const byReference = new Map();
  for (const result of results) {
    if (result.status !== "valid") continue;
    const key = result.normalized.externalConversionRef;
    const group = byReference.get(key) ?? [];
    group.push(result);
    byReference.set(key, group);
  }
  for (const group of byReference.values()) {
    if (group.length < 2) continue;
    const firstPayload = JSON.stringify(group[0].normalized);
    const allIdentical = group.every((result) => JSON.stringify(result.normalized) === firstPayload);
    if (allIdentical) {
      for (const duplicate of group.slice(1)) {
        duplicate.status = "duplicate";
        duplicate.errors = ["duplicate externalConversionRef within this batch"];
      }
    } else {
      for (const conflicting of group) {
        conflicting.status = "quarantined";
        conflicting.errors = ["conflicting rows share the same externalConversionRef"];
      }
    }
  }

  const counts = { total: results.length, valid: 0, duplicate: 0, quarantined: 0, rejected: 0 };
  for (const result of results) counts[result.status] += 1;
  return { writePerformed: false, counts, rows: results };
}
