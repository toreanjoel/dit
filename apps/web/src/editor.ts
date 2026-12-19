import {
  CustomDocument,
  Library,
  renderSentence,
  ShopType,
  type Library as LibraryType,
} from "@dit/schema";

/**
 * The sentence editor's draft model (task 13, SPEC section 5). A draft is the
 * form state of one custom document; it becomes a `CustomDocument` only when
 * it parses, and only then can it be saved.
 */

/** One clause of the draft: an amount limit and/or a shop type. */
export interface ClauseDraft {
  /** The amount in integer ZAR cents, or `undefined` for no limit (RULES R12). */
  amountCents: number | undefined;
  /** How the amount limit reads: "under" or "up to". */
  amountOp: "under" | "up_to";
  /** The shop type, or `undefined` for anywhere. */
  shop: ShopType | undefined;
}

/** The form state of one custom document. */
export interface Draft {
  /** The document name, 1 to 24 characters. */
  name: string;
  /** The Morse code as ASCII dots and dashes, or `""` for none. */
  code: string;
  /** The "for the next N minutes" duration, or `undefined` for none. */
  minutes: number | undefined;
  /** The clauses, joined by "or"; at least one must have a condition. */
  clauses: ClauseDraft[];
}

/** A clause with nothing filled in. */
export function emptyClause(): ClauseDraft {
  return { amountCents: undefined, amountOp: "under", shop: undefined };
}

/** A fresh draft: empty name, one empty clause, no duration. */
export function newDraft(): Draft {
  return { name: "", code: "", minutes: undefined, clauses: [emptyClause()] };
}

/**
 * Turn a draft name into a document id: lowercase, spaces to dashes, only
 * the characters the schema allows.
 *
 * @param name - the name as typed.
 * @returns the id, or `""` when the name has no usable characters.
 */
export function idFromName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/**
 * Check the draft in plain words before the schema does, so the message under
 * the form says what to fix (task 13: invalid input refused with a clear
 * message).
 *
 * @param candidate - the draft built into a document shape.
 * @returns the first problem in plain words, or `undefined` when the plain
 *   checks pass.
 */
function plainProblem(candidate: Record<string, unknown>): string | undefined {
  const name = String(candidate.name ?? "");
  const code = candidate.code;
  const minutes = candidate.minutes as number | undefined;
  const clauses = candidate.clauses as { conditions: unknown[] }[];
  if (name.trim() === "") return "Give the document a name.";
  if (idFromName(name) === "") return "The name needs a letter or a number to make an id.";
  if (code !== undefined && !/^[.-]{1,5}$/.test(String(code))) {
    return "Morse code must be 1 to 5 dots or dashes.";
  }
  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 240)) {
    return "Minutes must be a whole number between 1 and 240.";
  }
  if (clauses.length === 0) return "Add a clause: an amount limit or a shop type.";
  return undefined;
}

/** The document a draft describes, or the first schema problem with it. */
export function draftToDocument(draft: Draft):
  | { ok: true; document: CustomDocument }
  | { ok: false; message: string } {
  const clauses = draft.clauses
    .filter((clause) => clause.amountCents !== undefined || clause.shop !== undefined)
    .map((clause) => {
      const conditions = [];
      if (clause.amountCents !== undefined) {
        conditions.push({ type: "amount", op: clause.amountOp, cents: clause.amountCents });
      }
      if (clause.shop !== undefined) {
        conditions.push({ type: "shop", shop: clause.shop });
      }
      return { conditions };
    });
  const candidate: unknown = {
    id: idFromName(draft.name),
    name: draft.name,
    kind: "custom",
    ...(draft.code !== "" ? { code: draft.code } : {}),
    ...(draft.minutes !== undefined ? { minutes: draft.minutes } : {}),
    clauses,
  };
  const problem = plainProblem(candidate as Record<string, unknown>);
  if (problem !== undefined) return { ok: false, message: problem };
  const parsed = CustomDocument.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const where = first.path.length > 0 ? ` (${first.path.join(".")})` : "";
    return { ok: false, message: `${first.message}${where}` };
  }
  return { ok: true, document: parsed.data };
}

/**
 * The sentence the draft renders as, shown live under the form. An empty
 * draft has nothing to say yet.
 *
 * @param draft - the form state.
 * @returns the sentence, or `""` when the draft does not parse yet.
 */
export function sentenceOf(draft: Draft): string {
  const built = draftToDocument(draft);
  return built.ok ? renderSentence(built.document) : "";
}

/**
 * Add a draft document to a library and check the result against the schema,
 * so the page refuses a bad save before the server sees it (SPEC section 5).
 *
 * @param draft - the form state to add.
 * @param library - the library as it is on the server; `null` when nothing
 *   is saved yet.
 * @returns the library to send to `PUT /admin/library`, or the first problem.
 */
export function draftIntoLibrary(
  draft: Draft,
  library: LibraryType | null,
): { ok: true; library: LibraryType } | { ok: false; message: string } {
  const built = draftToDocument(draft);
  if (!built.ok) return built;
  const base: LibraryType = library ?? { version: 1, revision: 0, default: null, customs: [] };
  const candidate = { ...base, customs: [...base.customs, built.document] };
  const parsed = Library.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const where = first.path.length > 0 ? ` at ${first.path.join(".")}` : "";
    return { ok: false, message: `${first.message}${where}` };
  }
  return { ok: true, library: parsed.data };
}