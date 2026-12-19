// The document model schemas, copied from docs/SPEC.md section 5.
// Types are inferred from these schemas and never written twice (RULES.md R11).
import { z } from "zod";

/** A Morse code: 1 to 5 symbols. Stored as ASCII: "." is a dot, "-" is a dash. Shown as · and –. */
export const Morse = z.string().regex(/^[.-]{1,5}$/);

/** Money is integer ZAR cents. Never floats (RULES.md R12). */
export const Cents = z.number().int().min(1).max(10_000_000);

/** The longest a timed custom document may run, in minutes. */
export const MAX_MINUTES = 240;

/** The kind of shop a clause can limit purchases to. */
export const ShopType = z.enum([
  "groceries", "restaurants", "fuel", "transport", "pharmacy",
]);

/** One condition inside a clause: an amount limit or a shop type. */
export const Condition = z.discriminatedUnion("type", [
  z.object({ type: z.literal("amount"), op: z.enum(["under", "up_to"]), cents: Cents }),
  z.object({ type: z.literal("shop"), shop: ShopType }),
]);

/** Conditions in one clause are joined by "and". */
export const Clause = z.object({
  conditions: z.array(Condition).min(1).max(2),
});

const DocumentBase = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  name: z.string().min(1).max(24),
  code: Morse.optional(),
});

/** The default document. An empty clause list means "Allow nothing." */
export const DefaultDocument = DocumentBase.extend({
  kind: z.literal("default"),
  clauses: z.array(Clause).max(8),
});

/** A custom document. It may be timed with `minutes` ("for the next N minutes"). */
export const CustomDocument = DocumentBase.extend({
  kind: z.literal("custom"),
  clauses: z.array(Clause).min(1).max(8),
  minutes: z.number().int().min(1).max(MAX_MINUTES).optional(), // "for the next N minutes"
});

/**
 * The whole library: the version, the revision counter, the default document
 * (null until the guided setup is done) and the custom documents.
 *
 * Checks across the library run in a `superRefine` (docs/SPEC.md section 5),
 * so an invalid library can never be saved or compiled:
 * - a clause has at most one amount condition and at most one shop condition;
 * - document ids are unique, and "default" is reserved for the default document;
 * - Morse codes are unique across the default and all custom documents;
 * - only custom documents can have `minutes`.
 */
export const Library = z.object({
  version: z.literal(1),
  revision: z.number().int().min(0),      // goes up by one on every save
  default: DefaultDocument.nullable(),    // null until the guided setup is done
  customs: z.array(CustomDocument).max(32),
}).superRefine(checkLibrary);

/** A document: the default document or a custom document. */
export type Document = DefaultDocument | CustomDocument;

/** Check one clause: at most one amount and at most one shop condition. */
function checkClause(
  clause: z.infer<typeof Clause>,
  path: (number | string)[],
  ctx: z.RefinementCtx,
): void {
  let amounts = 0;
  let shops = 0;
  for (const condition of clause.conditions) {
    if (condition.type === "amount") amounts += 1;
    else shops += 1;
  }
  if (amounts > 1) {
    ctx.addIssue({ code: "custom", path, message: "A clause has at most one amount condition." });
  }
  if (shops > 1) {
    ctx.addIssue({ code: "custom", path, message: "A clause has at most one shop condition." });
  }
}

/** The cross-library checks from docs/SPEC.md section 5, run by `Library`. */
function checkLibrary(library: z.infer<typeof Library>, ctx: z.RefinementCtx): void {
  const ids = new Set<string>();
  const codes = new Set<string>();

  const checkDocument = (
    document: z.infer<typeof DefaultDocument> | z.infer<typeof CustomDocument>,
    path: (number | string)[],
    reserved: boolean,
  ): void => {
    if (ids.has(document.id)) {
      ctx.addIssue({ code: "custom", path: [...path, "id"], message: `Duplicate document id "${document.id}".` });
    }
    if (reserved && document.id === "default") {
      ctx.addIssue({ code: "custom", path: [...path, "id"], message: `"default" is reserved for the default document.` });
    }
    ids.add(document.id);
    if (document.code !== undefined) {
      if (codes.has(document.code)) {
        ctx.addIssue({ code: "custom", path: [...path, "code"], message: `Duplicate Morse code.` });
      }
      codes.add(document.code);
    }
    document.clauses.forEach((clause, index) => {
      checkClause(clause, [...path, "clauses", index], ctx);
    });
  };

  if (library.default !== null) {
    checkDocument(library.default, ["default"], false);
  }
  library.customs.forEach((document, index) => {
    checkDocument(document, ["customs", index], true);
  });
}

/** The inferred type of the shop type enum (docs/SPEC.md section 5). */
export type ShopType = z.infer<typeof ShopType>;

/** The inferred type of one condition (docs/SPEC.md section 5). */
export type Condition = z.infer<typeof Condition>;

/** The inferred type of one clause (docs/SPEC.md section 5). */
export type Clause = z.infer<typeof Clause>;

/** The inferred type of the default document (docs/SPEC.md section 5). */
export type DefaultDocument = z.infer<typeof DefaultDocument>;

/** The inferred type of a custom document (docs/SPEC.md section 5). */
export type CustomDocument = z.infer<typeof CustomDocument>;

/** The inferred type of the library (docs/SPEC.md section 5). */
export type Library = z.infer<typeof Library>;