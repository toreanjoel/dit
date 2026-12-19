import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";

/** How long a confirm token works. */
const CONFIRM_MS = 60_000;

/** One pending "Remove code" upload. */
export interface ConfirmToken {
  /** The token the device sends back. */
  token: string;
  /** When it stops working, in epoch milliseconds. */
  expiresAt: number;
}

/**
 * Create a one-time confirm token for an "open" upload.
 *
 * "Remove code" allows everything, so it is never a single tap (RULES.md R21):
 * the first request answers `needs_confirm` and carries this token.
 *
 * @param db - the open database, for the audit row.
 * @param now - the clock, in epoch milliseconds.
 * @returns the token and when it expires.
 */
export function createConfirmToken(db: Database.Database, now: number): ConfirmToken {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = now + CONFIRM_MS;
  db.prepare(
    "INSERT INTO audit (at, actor, target, result, code_hash) VALUES (?, ?, ?, ?, NULL)",
  ).run(new Date(now).toISOString(), "device", token, "confirm_issued");
  return { token, expiresAt };
}

/**
 * Check a confirm token: it must be unexpired and unused.
 *
 * Tokens live in the audit table on purpose — issuing and consuming both write
 * a row, so there is a record either way.
 *
 * @param db - the open database.
 * @param token - the token the device sent.
 * @param now - the clock, in epoch milliseconds.
 * @returns whether the token may complete the upload.
 */
export function consumeConfirmToken(
  db: Database.Database,
  token: string,
  now: number,
): boolean {
  const issued = db
    .prepare(
      "SELECT at FROM audit WHERE target = ? AND result = 'confirm_issued' ORDER BY id DESC LIMIT 1",
    )
    .get(token) as { at: string } | undefined;
  if (!issued) return false;
  if (new Date(issued.at).getTime() + CONFIRM_MS <= now) return false;

  const spent = db
    .prepare("SELECT id FROM audit WHERE target = ? AND result = 'confirm_used' LIMIT 1")
    .get(token);
  if (spent) return false;

  db.prepare(
    "INSERT INTO audit (at, actor, target, result, code_hash) VALUES (?, ?, ?, ?, NULL)",
  ).run(new Date(now).toISOString(), "device", token, "confirm_used");
  return true;
}