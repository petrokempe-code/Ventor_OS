import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const COST = 32_768;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const MAX_MEMORY = 64 * 1024 * 1024;
const HASH_PATTERN = /^scrypt\$(32768)\$(8)\$(1)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/;

function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12) {
    throw new TypeError("Password must contain at least 12 characters.");
  }
  if (password.length > 1024) {
    throw new RangeError("Password must not exceed 1024 characters.");
  }
}

function decodeCanonicalBase64Url(value) {
  const decoded = Buffer.from(value, "base64url");
  return decoded.toString("base64url") === value ? decoded : null;
}

async function derive(password, salt) {
  return scrypt(password, salt, KEY_LENGTH, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
    maxmem: MAX_MEMORY
  });
}

export async function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt);
  return [
    "scrypt",
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString("base64url"),
    key.toString("base64url")
  ].join("$");
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== "string" || password.length < 12 || password.length > 1024 ||
      typeof encodedHash !== "string") {
    return false;
  }

  const match = HASH_PATTERN.exec(encodedHash);
  if (!match) return false;

  const salt = decodeCanonicalBase64Url(match[4]);
  const expected = decodeCanonicalBase64Url(match[5]);
  if (!salt || salt.length !== SALT_LENGTH || !expected || expected.length !== KEY_LENGTH) {
    return false;
  }

  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected);
}
