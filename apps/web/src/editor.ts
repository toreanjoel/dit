import {
  CustomDocument,
  Library,
  renderSentence,
  SHOP_TYPES,
  ShopType,
  type Library as LibraryType,
} from "@dit/schema";

/**
 * The sentence editor's draft model (tasks 13 and 14, SPEC section 8). A
 * draft is the state of one custom document. Every part of the sentence is a
 * token that is either present or not: a new document is the shortest
 * sentence, "Allow purchases under R___.", and it grows only when a word is
 * added. Parts that have not been added are never shown as empty fields.
 */

/** The amount token: present once the owner has added it, then filled in. */
export interface AmountToken {
  /** Whether the amount part is in the sentence. */
  present: boolean;
  /** How the amount reads: "under" or "up to"; the owner can switch it. */
  op: "under" | "up_to";
  /** The amount in integer ZAR cents (RULES R12), or `undefined` until typed. */
  cents: number | undefined;
}

/** The shop token: "and only at ___" with a type to pick. */
export interface ShopToken {
  /** Whether the shop part is in the sentence. */
  present: boolean;
  /** The shop type, or `undefined` until picked. */
  shop: ShopType | undefined;
}

/** The duration token: "for the next ___ minutes", custom documents only. */
export interface MinutesToken {
  /** Whether the duration part is in the sentence. */
  present: boolean;
  /** The minutes, or `undefined` until typed. */
  minutes: number | undefined;
}

/** One clause of the draft: an amount and/or a shop. */
export interface ClauseDraft {
  amount: AmountToken;
  shop: ShopToken;
}

/** The form state of one custom document. */
export interface Draft {
  /** The document name, 1 to 24 characters. */
  name: string;
  /** The Morse code as ASCII dots and dashes, or `""` for none. */
  code: string;
  /** The "for the next N minutes" duration; once per document. */
  minutes: MinutesToken;
  /** The clauses, joined by "or"; a new document has one clause. */
  clauses: ClauseDraft[];
}

/**
 * A fresh draft: the shortest sentence, "Allow purchases under R___.", with
 * the amount token present but empty and selected (SPEC section 8).
 */
export function newDraft(): Draft {
  return {
    name: "",
    code: "",
    minutes: { present: false, minutes: undefined },
    clauses: [{ amount: { present: true, op: "under", cents: undefined }, shop: { present: false, shop: undefined } }],
  };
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
 * Which hint words the sentence offers right now (SPEC section 8): "and" only
 * when the last clause has no shop type yet, "or" as a new clause up to the
 * schema's eight, "for" once per custom document.
 *
 * @param draft - the form state.
 * @returns which of the three words can be added.
 */
export function canAdd(draft: Draft): { and: boolean; or: boolean; for: boolean } {
  const last = draft.clauses[draft.clauses.length - 1];
  return {
    and: last !== undefined && !last.shop.present,
    or: draft.clauses.length < 8,
    for: !draft.minutes.present,
  };
}

/**
 * Check the draft in plain words before the schema does, so the message under
 * the sentence says what to fix (task 13: invalid input refused with a clear
 * message).
 *
 * @param draft - the form state.
 * @returns the first problem in plain words, or `undefined` when the draft is
 *   complete and valid.
 */
export function plainProblem(draft: Draft): string | undefined {
  const name = draft.name.trim();
  if (name === "") return "Give the document a name.";
  if (idFromName(name) === "") return "The name needs a letter or a number to make an id.";
  if (draft.code !== "" && !/^[.-]{1,5}$/.test(draft.code)) {
    return "Morse code must be 1 to 5 dots or dashes.";
  }
  const anyPart = draft.clauses.some(
    (clause) => clause.amount.present || clause.shop.present,
  );
  if (!anyPart) return "The sentence is empty: add an amount, a shop, or a duration.";
  for (const clause of draft.clauses) {
    if (clause.amount.present && clause.amount.cents === undefined) {
      return "Type an amount for the “under R___” token.";
    }
    if (clause.shop.present && clause.shop.shop === undefined) {
      return "Pick a shop type for the “and only at ___” token.";
    }
  }
  if (draft.minutes.present && draft.minutes.minutes === undefined) {
    return "Type the minutes for the “for the next ___ minutes” token.";
  }
  return undefined;
}

/**
 * The document a complete draft describes, or the first problem with it.
 *
 * @param draft - the form state.
 * @returns the document, or the first problem in plain words or schema words.
 */
export function draftToDocument(draft: Draft):
  | { ok: true; document: CustomDocument }
  | { ok: false; message: string } {
  const problem = plainProblem(draft);
  if (problem !== undefined) return { ok: false, message: problem };
  const clauses = draft.clauses.map((clause) => {
    const conditions = [];
    if (clause.amount.present) {
      conditions.push({ type: "amount", op: clause.amount.op, cents: clause.amount.cents });
    }
    if (clause.shop.present) {
      conditions.push({ type: "shop", shop: clause.shop.shop });
    }
    return { conditions };
  });
  const candidate: unknown = {
    id: idFromName(draft.name),
    name: draft.name,
    kind: "custom",
    ...(draft.code !== "" ? { code: draft.code } : {}),
    ...(draft.minutes.present ? { minutes: draft.minutes.minutes } : {}),
    clauses,
  };
  const parsed = CustomDocument.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    const where = first.path.length > 0 ? ` (${first.path.join(".")})` : "";
    return { ok: false, message: `${first.message}${where}` };
  }
  return { ok: true, document: parsed.data };
}

/**
 * The sentence the draft renders as, shown live. A token that is present but
 * not filled in reads as its blank: "R___", "___", "___ minutes".
 *
 * @param draft - the form state.
 * @returns the sentence with blanks for the tokens still to fill in.
 */
export function sentenceOf(draft: Draft): string {
  const built = draftToDocument(draft);
  if (built.ok) return renderSentence(built.document);
  // Show the sentence as it stands, with blanks where tokens are empty.
  const clauseTexts: string[] = [];
  for (const clause of draft.clauses) {
    const bits: string[] = [];
    if (clause.amount.present) {
      const op = clause.amount.op === "under" ? "under" : "up to";
      const money =
        clause.amount.cents === undefined ? "R___" : `R${clause.amount.cents / 100}`;
      bits.push(`${op} ${money}`);
    }
    if (clause.shop.present) {
      const words = clause.shop.shop === undefined ? "___" : SHOP_TYPES[clause.shop.shop].words;
      bits.push(`and only at ${words}`);
    }
    if (bits.length > 0) clauseTexts.push(bits.join(" "));
  }
  let text =
    clauseTexts.length > 0 ? `Allow purchases ${clauseTexts.join(", or ")}.` : "Allow purchases .";
  if (draft.minutes.present) {
    const minutes = draft.minutes.minutes === undefined ? "___" : String(draft.minutes.minutes);
    text = `${text.slice(0, -1)} for the next ${minutes} minutes.`;
  }
  return text;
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