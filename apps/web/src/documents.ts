import { Library, renderSentence, type Document } from "@dit/schema";
import { sentenceParts, type SentencePart } from "./sentence-parts.js";

/** One document as the read-only list shows it. */
export interface DocumentRow {
  /** The document's id, used when uploading. */
  id: string;
  /** The document's name, shown as the row heading. */
  name: string;
  /** `default` or `custom`, shown as a label. */
  kind: "default" | "custom";
  /** The Morse code the document answers with, when it has one. */
  code: string | undefined;
  /** The sentence rendered from the clauses (SPEC section 5). */
  sentence: string;
  /** The sentence as coloured parts, for the page to draw (task 14). */
  parts: SentencePart[];
}

/** The shape `GET /admin/library` answers with. */
export interface LibraryResponse {
  /** The newest revision, `0` when nothing is saved yet. */
  revision: number;
  /** When the newest revision was saved, `null` when nothing is saved yet. */
  savedAt: string | null;
  /** The library itself, `null` when nothing is saved yet. */
  library: unknown;
}

/** What the page shows about the saved library, ready for the status line. */
export interface Status {
  /** The text of the status line. */
  text: string;
  /** Whether a library is shown at all. */
  hasLibrary: boolean;
}

/**
 * Turn the answer of `GET /admin/library` into a status line and the document
 * rows, refusing anything that is not a valid library (SPEC section 5).
 *
 * @param response - the parsed JSON body of `GET /admin/library`.
 * @returns the status line, the rows and the parsed library (for the editor
 *   to build on); `hasLibrary` is false when nothing is saved yet, the rows
 *   are empty and the library is `null`.
 * @throws when a library is present but is not a valid library, naming the
 *   first problem.
 */
export function toPage(
  response: LibraryResponse,
): { status: Status; rows: DocumentRow[]; library: Library | null } {
  if (response.library === null || response.library === undefined) {
    return {
      status: { text: "Nothing saved yet.", hasLibrary: false },
      rows: [],
      library: null,
    };
  }
  const parsed = Library.safeParse(response.library);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const where = first.path.length > 0 ? ` at ${first.path.join(".")}` : "";
    throw new Error(`${first.message}${where}`);
  }
  const library = parsed.data;
  return {
    status: {
      text: `Revision ${response.revision}, saved ${response.savedAt ?? "unknown time"}.`,
      hasLibrary: true,
    },
    rows: rowsFromLibrary(library),
    library,
  };
}

/**
 * List the documents of a library, default first, each with its sentence.
 *
 * @param library - the parsed library (SPEC section 5).
 * @returns one row per document, in the order the library lists them.
 */
export function rowsFromLibrary(library: Library): DocumentRow[] {
  const documents: Document[] = [library.default, ...library.customs].filter(
    (document): document is Document => document !== undefined,
  );
  return documents.map((document) => ({
    id: document.id,
    name: document.name,
    kind: document.kind,
    code: document.code,
    sentence: renderSentence(document),
    parts: sentenceParts(document),
  }));
}