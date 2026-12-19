import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** The cost factor and key length used for password hashes. */
const SCRYPT_N = 16384;
const KEY_LENGTH = 64;

/**
 * Hash a password for `DIT_ADMIN_PASSWORD_HASH`.
 *
 * The result is `scrypt:<n>:<salt in hex>:<hash in hex>` so the cost factor
 * can be raised later without breaking existing hashes.
 *
 * @param password - the plain password. Never stored or logged.
 * @returns the hash string.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N });
  return `scrypt:${SCRYPT_N}:${salt.toString("hex")}:${hash.toString("hex")}`;
}

/**
 * Check a password against a stored hash.
 *
 * The comparison is length-safe and constant-time.
 *
 * @param password - the password to check.
 * @param stored - the hash from `hashPassword`, or an unset value.
 * @returns whether they match. Never throws on a malformed hash.
 */
export function checkPassword(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split(":");
  const [scheme, nText, saltText, hashText] = parts as [string, string, string, string];
  if (parts.length !== 4 || scheme !== "scrypt") return false;
  const n = Number(nText);
  if (!Number.isInteger(n) || n <= 0) return false;
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltText, "hex");
    expected = Buffer.from(hashText, "hex");
  } catch {
    return false;
  }
  const actual = scryptSync(password, salt, expected.length, { N: n });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}