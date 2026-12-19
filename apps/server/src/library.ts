import type Database from "better-sqlite3";
import { Library } from "@dit/schema";

/** A library as it is stored: the parsed document plus its revision and time. */
export interface StoredLibrary {
  /** The revision number of this copy. */
  revision: number;
  /** The ISO time the revision was saved. */
  savedAt: string;
  /** The library itself. */
  library: Library;
}

/**
 * Read the newest saved library.
 *
 * @param db - the open database.
 * @returns the newest revision, or `undefined` when nothing is saved yet.
 */
export function readLibrary(db: Database.Database): StoredLibrary | undefined {
  const row = db
    .prepare("SELECT revision, json, saved_at FROM library ORDER BY revision DESC LIMIT 1")
    .get() as { revision: number; json: string; saved_at: string } | undefined;
  if (!row) return undefined;
  return {
    revision: row.revision,
    savedAt: row.saved_at,
    library: Library.parse(JSON.parse(row.json)),
  };
}

/**
 * Save a library after validating it. Saving never uploads (RULES.md R10).
 *
 * Every accepted save becomes a new revision; earlier revisions stay in the
 * table, so history survives.
 *
 * @param db - the open database.
 * @param candidate - the value to validate and store. Untrusted, so it is
 *   parsed rather than trusted.
 * @returns the saved revision and its time.
 * @throws when the value is not a valid library, naming the first problem.
 */
export function saveLibrary(
  db: Database.Database,
  candidate: unknown,
): { revision: number; savedAt: string } {
  const parsed = Library.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const where = first.path.length > 0 ? ` at ${first.path.join(".")}` : "";
    throw new LibraryRejected(`${first.message}${where}`);
  }
  const revision = nextRevision(db);
  const savedAt = new Date().toISOString();
  // The revision inside the JSON is kept equal to the row, so a device's
  // `revision` and the compiled library always agree.
  const storedJson = JSON.stringify({ ...parsed.data, revision });
  db.prepare("INSERT INTO library (revision, json, saved_at) VALUES (?, ?, ?)").run(
    revision,
    storedJson,
    savedAt,
  );
  return { revision, savedAt };
}

/**
 * The revision number a new save would get.
 *
 * @param db - the open database.
 * @returns one more than the highest revision, or 1 when empty.
 */
export function nextRevision(db: Database.Database): number {
  const row = db.prepare("SELECT MAX(revision) AS max FROM library").get() as
    | { max: number | null }
    | undefined;
  return (row?.max ?? 0) + 1;
}

/** Raised when a library cannot be saved. Carries a message for the owner. */
export class LibraryRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryRejected";
  }
}