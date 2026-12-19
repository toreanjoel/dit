import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";

/** How long a pairing code stays usable. */
const PAIRING_CODE_MS = 5 * 60_000;

/** A pairing code as the documents page shows it. */
export interface PairingCode {
  /** The one-time code, shown as text and QR. */
  code: string;
  /** When it stops working, in epoch milliseconds. */
  expiresAt: number;
}

/** A paired device, as the server stores it. */
export interface Device {
  /** The device id, sent as `X-Dit-Device`. */
  id: string;
  /** The name the owner gave it. */
  name: string;
  /** The 32-byte secret, base64url. Never sent to a device again. */
  secret: string;
  /** When it paired, as ISO text. */
  pairedAt: string;
  /** When it was revoked, as ISO text, or null. */
  revokedAt: string | null;
}

/**
 * Create a one-time pairing code.
 *
 * The code is 8 random characters from an alphabet with no look-alikes, so it
 * can be typed or scanned once from the documents page.
 *
 * @param db - the open database.
 * @param now - the clock, in epoch milliseconds.
 * @returns the code and when it expires.
 */
export function createPairingCode(db: Database.Database, now: number): PairingCode {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let code = "";
  for (const byte of bytes) code += alphabet[byte % alphabet.length];
  const expiresAt = now + PAIRING_CODE_MS;
  db.prepare("INSERT INTO pairing_codes (code, expires_at, used_at) VALUES (?, ?, NULL)").run(
    code,
    new Date(expiresAt).toISOString(),
  );
  return { code, expiresAt };
}

/**
 * Exchange a pairing code for a device id and secret.
 *
 * The code works once. The secret is returned to the device only here; the
 * server keeps it, and no later request carries it.
 *
 * @param db - the open database.
 * @param code - the code the device presents.
 * @param deviceName - the name the owner gave the device.
 * @param now - the clock, in epoch milliseconds.
 * @returns the new device, or `undefined` when the code is unknown, used or
 *   expired.
 */
export function pairDevice(
  db: Database.Database,
  code: string,
  deviceName: string,
  now: number,
): Device | undefined {
  const row = db
    .prepare("SELECT code, expires_at, used_at FROM pairing_codes WHERE code = ?")
    .get(code) as { code: string; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at !== null) return undefined;
  if (new Date(row.expires_at).getTime() <= now) return undefined;

  const device: Device = {
    id: randomBytes(16).toString("base64url"),
    name: deviceName,
    secret: randomBytes(32).toString("base64url"),
    pairedAt: new Date(now).toISOString(),
    revokedAt: null,
  };
  db.prepare(
    "INSERT INTO devices (id, name, secret, paired_at, revoked_at) VALUES (?, ?, ?, ?, NULL)",
  ).run(device.id, device.name, device.secret, device.pairedAt);
  db.prepare("UPDATE pairing_codes SET used_at = ? WHERE code = ?").run(
    device.pairedAt,
    row.code,
  );
  return device;
}

/**
 * Look up a device that may still sign requests.
 *
 * @param db - the open database.
 * @param id - the device id from the request header.
 * @returns the device, or `undefined` when it is unknown or revoked.
 */
export function findDevice(db: Database.Database, id: string): Device | undefined {
  const row = db
    .prepare("SELECT id, name, secret, paired_at, revoked_at FROM devices WHERE id = ?")
    .get(id) as
    | { id: string; name: string; secret: string; paired_at: string; revoked_at: string | null }
    | undefined;
  if (!row || row.revoked_at !== null) return undefined;
  return {
    id: row.id,
    name: row.name,
    secret: row.secret,
    pairedAt: row.paired_at,
    revokedAt: row.revoked_at,
  };
}

/**
 * List the paired devices, newest first.
 *
 * @param db - the open database.
 * @returns the devices with their secrets removed, for the documents page.
 */
export function listDevices(db: Database.Database): Omit<Device, "secret">[] {
  const rows = db
    .prepare("SELECT id, name, paired_at, revoked_at FROM devices ORDER BY paired_at DESC")
    .all() as { id: string; name: string; paired_at: string; revoked_at: string | null }[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    pairedAt: row.paired_at,
    revokedAt: row.revoked_at,
  }));
}

/**
 * Revoke a device, so its signed requests are refused from now on.
 *
 * @param db - the open database.
 * @param id - the device to revoke.
 * @param now - the clock, in epoch milliseconds.
 * @returns whether a device was revoked.
 */
export function revokeDevice(db: Database.Database, id: string, now: number): boolean {
  const result = db
    .prepare("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
    .run(new Date(now).toISOString(), id);
  return result.changes > 0;
}