import test from "node:test";
import assert from "node:assert/strict";
import {
  createAffiliateImportPreviewToken,
  verifyAffiliateImportPreviewToken
} from "../src/affiliate/import-preview-token.js";

const secret = "test-only-signing-secret-with-at-least-32-bytes";
const preview = {
  previewId: "33333333-3333-4333-8333-333333333333",
  actorId: "owner",
  programId: "11111111-1111-4111-8111-111111111111",
  rows: [{ rowNumber: 1, status: "valid", normalized: {
    programId: "11111111-1111-4111-8111-111111111111",
    externalConversionRef: "partner-1", status: "pending",
    amount: "12.50", currency: "EUR", occurredAt: "2026-12-01T10:00:00.000Z"
  }}]
};

test("affiliate import preview token round-trips the immutable preview and binds actor and expiry", () => {
  const token = createAffiliateImportPreviewToken({ secret, preview, now: 1_000_000, ttlSeconds: 300 });
  const verified = verifyAffiliateImportPreviewToken({ secret, token, actorId: "owner", now: 1_001_000 });
  assert.deepEqual(verified, { ...preview, expiresAt: 1_300_000 });
});

test("affiliate import preview token rejects a different actor", () => {
  const token = createAffiliateImportPreviewToken({ secret, preview, now: 1_000_000 });
  assert.throws(() => verifyAffiliateImportPreviewToken({ secret, token, actorId: "intruder", now: 1_001_000 }), /actor/);
});

test("affiliate import preview token rejects tampering and expiration", () => {
  const token = createAffiliateImportPreviewToken({ secret, preview, now: 1_000_000 });
  const [payload, signature] = token.split(".");
  const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), actorId: "intruder" })).toString("base64url") + "." + signature;
  assert.throws(() => verifyAffiliateImportPreviewToken({ secret, token: tampered, actorId: "owner", now: 1_001_000 }), /signature/);
  assert.throws(() => verifyAffiliateImportPreviewToken({ secret, token, actorId: "owner", now: 1_400_000 }), /expired/);
});
