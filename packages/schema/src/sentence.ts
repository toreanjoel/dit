// The sentence renderer (docs/SPEC.md section 5). The documents page, the
// phone and the tests all use this one function; the sentence is generated
// from the data and never stored.
import type { Document } from "./schema.js";
import { SHOP_TYPES } from "./shops.js";

/**
 * Write money as "R800", or "R59.50" when the cents are not zero.
 * @param cents the amount in integer ZAR cents.
 * @returns the amount as it is written in the sentence.
 */
function formatCents(cents: number): string {
  const rand = Math.floor(cents / 100);
  const remainder = cents % 100;
  return remainder === 0 ? `R${rand}` : `R${rand}.${String(remainder).padStart(2, "0")}`;
}

/**
 * Render one clause: the amount comes first, then the shop type, joined by
 * " and ". A clause with no shop type ends with "anywhere" only when the
 * document has more than one clause (docs/SPEC.md section 5).
 * @param clause the clause to render.
 * @param manyClauses whether the document has more than one clause.
 * @returns the clause as it is written in the sentence.
 */
function renderClause(clause: Document["clauses"][number], manyClauses: boolean): string {
  const bits: string[] = [];
  for (const condition of clause.conditions) {
    if (condition.type === "amount") {
      const op = condition.op === "under" ? "under" : "up to";
      bits.push(`${op} ${formatCents(condition.cents)}`);
    } else {
      bits.push(`only at ${SHOP_TYPES[condition.shop].words}`);
    }
  }
  const text = bits.join(" and ");
  const hasShop = clause.conditions.some((condition) => condition.type === "shop");
  return !hasShop && manyClauses ? `${text} anywhere` : text;
}

/**
 * Generate the sentence for a document (docs/SPEC.md section 5).
 *
 * - Start with "Allow purchases ". A document with no clauses renders as "Allow nothing.".
 * - Clauses are joined by ", or ".
 * - A timed custom document ends with " for the next N minutes".
 * - The sentence ends with a full stop.
 * @param document the default or custom document to render.
 * @returns the sentence, with a full stop at the end.
 */
export function renderSentence(document: Document): string {
  if (document.clauses.length === 0) {
    return "Allow nothing.";
  }
  const manyClauses = document.clauses.length > 1;
  const clauses = document.clauses.map((clause) => renderClause(clause, manyClauses)).join(", or ");
  if (document.kind === "custom" && document.minutes !== undefined) {
    return `Allow purchases ${clauses} for the next ${document.minutes} minutes.`;
  }
  return `Allow purchases ${clauses}.`;
}