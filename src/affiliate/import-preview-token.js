import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_TOKEN_LENGTH = 262144;

function requireSecret(secret) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new TypeError("Affiliate import signing secret must contain at least 32 bytes");
  }
}

function signatureFor(secret, payload) {
  return createHmac("sha256", secret).update(payload).digest();
}

export function createAffiliateImportPreviewToken({
  secret,
  preview,
  now = Date.now(),
  ttlSeconds = 300
}) {
  requireSecret(secret);
  if (!preview || typeof preview !== "object" || Array.isArray(preview) ||
      typeof preview.previewId !== "string" || typeof preview.actorId !== "string" ||
      typeof preview.programId !== "string" || !Array.isArray(preview.rows)) {
    throw new TypeError("A complete affiliate import preview is required");
  }
  if (!Number.isFinite(now) || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 900) {
    throw new RangeError("Preview token lifetime must be between 1 and 900 seconds");
  }

  const expiresAt = now + ttlSeconds * 1000;
  const payload = Buffer.from(JSON.stringify({ preview, expiresAt }), "utf8").toString("base64url");
  const signature = signatureFor(secret, payload).toString("base64url");
  const token = `${payload}.${signature}`;
  if (token.length > MAX_TOKEN_LENGTH) throw new RangeError("Affiliate preview token is too large");
  return token;
}

export function verifyAffiliateImportPreviewToken({
  secret,
  token,
  actorId,
  now = Date.now()
}) {
  requireSecret(secret);
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) {
    throw new TypeError("Invalid affiliate import preview token");
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] ||
      !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) {
    throw new TypeError("Invalid affiliate import preview token");
  }

  const expected = signatureFor(secret, parts[0]);
  let supplied;
  try {
    supplied = Buffer.from(parts[1], "base64url");
  } catch {
    throw new TypeError("Invalid affiliate import preview token signature");
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new Error("Affiliate import preview token signature is invalid");
  }

  let envelope;
  try {
    envelope = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw new TypeError("Invalid affiliate import preview token payload");
  }
  const preview = envelope?.preview;
  if (!preview || typeof preview !== "object" || Array.isArray(preview) ||
      typeof preview.previewId !== "string" || typeof preview.actorId !== "string" ||
      typeof preview.programId !== "string" || !Array.isArray(preview.rows) ||
      !Number.isFinite(envelope.expiresAt)) {
    throw new TypeError("Invalid affiliate import preview token payload");
  }
  if (preview.actorId !== actorId) throw new Error("Affiliate import preview token actor mismatch");
  if (!Number.isFinite(now) || envelope.expiresAt <= now) {
    throw new Error("Affiliate import preview token expired");
  }
  return { ...preview, expiresAt: envelope.expiresAt };
}
