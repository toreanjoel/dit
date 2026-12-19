import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";

/** How long a request timestamp may drift from the server clock. */
const TIMESTAMP_WINDOW_MS = 60_000;

/** How long a nonce is remembered. */
const NONCE_MS = 5 * 60_000;

/** How long a stored request answer is kept. */
const REQUEST_MS = 24 * 60 * 60_000;

/** The four headers every signed request carries (docs/SPEC.md section 7). */
export interface SignatureHeaders {
  deviceId?: string;
  timestamp?: string;
  nonce?: string;
  signature?: string;
}

/** Why a request was refused. */
export type RejectReason =
  | "missing_headers"
  | "unknown_device"
  | "timestamp_out_of_window"
  | "nonce_replayed"
  | "bad_signature";

/**
 * The string that is signed: the method, path, timestamp, nonce and the hash
 * of the body, each on its own line (docs/SPEC.md section 7).
 *
 * @param method - the HTTP method, upper case.
 * @param path - the request path, without a query string.
 * @param timestamp - the epoch milliseconds from the header.
 * @param nonce - the nonce from the header.
 * @param body - the raw request body, empty when there is none.
 * @returns the text to sign.
 */
export function signingString(
  method: string,
  path: string,
  timestamp: string,
  nonce: string,
  body: string,
): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${bodyHash}`;
}

/**
 * Sign a request the way the Android and TypeScript clients do.
 *
 * Used by the tests and the scripts; a device signs the same way.
 *
 * @param secret - the device secret, base64url.
 * @param method - the HTTP method.
 * @param path - the request path.
 * @param timestamp - the epoch milliseconds.
 * @param nonce - the nonce.
 * @param body - the raw body.
 * @returns the signature, base64url.
 */
export function signRequest(
  secret: string,
  method: string,
  path: string,
  timestamp: string,
  nonce: string,
  body: string,
): string {
  return createHmac("sha256", Buffer.from(secret, "base64url"))
    .update(signingString(method, path, timestamp, nonce, body))
    .digest("base64url");
}

/**
 * Check the four headers of a signed request.
 *
 * All four conditions in docs/SPEC.md section 7 must hold: the device exists
 * and is not revoked, the timestamp is within 60 seconds, the nonce has not
 * been seen in the last 5 minutes, and the signature matches in constant time.
 *
 * @param db - the open database, for the nonce store.
 * @param lookup - finds the device by id; returns `undefined` when unknown.
 * @param headers - the four headers from the request.
 * @param method - the HTTP method.
 * @param path - the request path.
 * @param body - the raw request body.
 * @param now - the clock, in epoch milliseconds.
 * @returns `null` when the request is accepted, otherwise the reason.
 */
export function verifyRequest(
  db: Database.Database,
  lookup: (id: string) => { secret: string } | undefined,
  headers: SignatureHeaders | undefined,
  method: string,
  path: string,
  body: string,
  now: number,
): RejectReason | null {
  if (!headers?.deviceId || !headers.timestamp || !headers.nonce || !headers.signature) {
    return "missing_headers";
  }
  const device = lookup(headers.deviceId);
  if (!device) return "unknown_device";

  const timestamp = Number(headers.timestamp);
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > TIMESTAMP_WINDOW_MS) {
    return "timestamp_out_of_window";
  }

  prune(db, now);
  const seen = db.prepare("SELECT nonce FROM nonces WHERE nonce = ?").get(headers.nonce);
  if (seen) return "nonce_replayed";

  const expected = signRequest(
    device.secret,
    method,
    path,
    headers.timestamp,
    headers.nonce,
    body,
  );
  const actual = Buffer.from(headers.signature);
  const want = Buffer.from(expected);
  if (actual.length !== want.length || !timingSafeEqual(actual, want)) {
    return "bad_signature";
  }

  db.prepare("INSERT INTO nonces (nonce, seen_at) VALUES (?, ?)").run(
    headers.nonce,
    new Date(now).toISOString(),
  );
  return null;
}

/**
 * Remove nonces and stored answers older than their window.
 *
 * Called when a request arrives, so there is no timer (RULES.md R6).
 *
 * @param db - the open database.
 * @param now - the clock, in epoch milliseconds.
 */
export function prune(db: Database.Database, now: number): void {
  db.prepare("DELETE FROM nonces WHERE seen_at < ?").run(
    new Date(now - NONCE_MS).toISOString(),
  );
  db.prepare("DELETE FROM requests WHERE created_at < ?").run(
    new Date(now - REQUEST_MS).toISOString(),
  );
}

/**
 * Remember the answer to a request id, so a repeat uploads nothing (RULES.md R16).
 *
 * @param db - the open database.
 * @param requestId - the id the device sent.
 * @param answer - the JSON answer to store and replay.
 * @param now - the clock, in epoch milliseconds.
 */
export function storeRequestId(
  db: Database.Database,
  requestId: string,
  answer: unknown,
  now: number,
): void {
  db.prepare("INSERT OR IGNORE INTO requests (request_id, answer, created_at) VALUES (?, ?, ?)").run(
    requestId,
    JSON.stringify(answer),
    new Date(now).toISOString(),
  );
}

/**
 * Find the stored answer for a request id.
 *
 * @param db - the open database.
 * @param requestId - the id the device sent.
 * @returns the stored answer, or `undefined` when this is the first time.
 */
export function findRequestId(db: Database.Database, requestId: string): unknown | undefined {
  const row = db
    .prepare("SELECT answer FROM requests WHERE request_id = ?")
    .get(requestId) as { answer: string } | undefined;
  if (!row) return undefined;
  return JSON.parse(row.answer) as unknown;
}

/**
 * Make a nonce for a client to send.
 *
 * @returns 16 random bytes, base64url.
 */
export function newNonce(): string {
  return randomBytes(16).toString("base64url");
}