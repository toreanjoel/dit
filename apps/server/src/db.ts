import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";

/** The tables the server keeps, from docs/SPEC.md section 12. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS library (
  revision   INTEGER PRIMARY KEY,
  json       TEXT NOT NULL,
  saved_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  secret      TEXT NOT NULL,
  paired_at   TEXT NOT NULL,
  revoked_at  TEXT
);
CREATE TABLE IF NOT EXISTS pairing_codes (
  code       TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE TABLE IF NOT EXISTS nonces (
  nonce     TEXT PRIMARY KEY,
  seen_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  request_id  TEXT PRIMARY KEY,
  answer      TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  actor      TEXT NOT NULL,
  target     TEXT NOT NULL,
  result     TEXT NOT NULL,
  code_hash  TEXT
);
`;

/**
 * Open the SQLite file, creating the directory and the tables when needed.
 *
 * The file is created with owner-only permissions before any data is written,
 * because it holds device secrets (RULES.md R14).
 *
 * @param dataDir - the directory that holds the file. Created if missing.
 * @returns the open database handle.
 */
export function openDatabase(dataDir: string): Database.Database {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, "dit.sqlite");
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  chmodSync(file, 0o600);
  db.exec(SCHEMA);
  return db;
}

/**
 * Close the database. Tests call this between restart simulations.
 *
 * @param db - the handle to close.
 */
export function closeDatabase(db: Database.Database): void {
  db.close();
}