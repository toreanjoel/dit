import { SHOP_TYPES, type Document } from "@dit/schema";

/**
 * The sentence as coloured parts (SPEC section 8): the same words the schema
 * renderer writes, but split into pieces the page can colour — plain text,
 * money, comparison, shop type, minutes. The documents page and the editor
 * both use this, so a saved document and a draft look alike.
 */

/** One piece of a sentence. */
export interface SentencePart {
  /** The kind of piece, which decides its colour. */
  kind: "text" | "hint" | "money" | "comparison" | "shop" | "minutes";
  /** The words, exactly as the schema renderer writes them. */
  text: string;
}

/** Write money as "R800", as the schema renderer does. */
function formatCents(cents: number): string {
  const rand = Math.floor(cents / 100);
  const remainder = cents % 100;
  return remainder === 0 ? `R${rand}` : `R${rand}.${String(remainder).padStart(2, "0")}`;
}

/**
 * Split a document's sentence into coloured parts.
 *
 * @param document - the default or custom document.
 * @returns the parts of the sentence, in reading order.
 */
export function sentenceParts(document: Document): SentencePart[] {
  if (document.clauses.length === 0) {
    return [{ kind: "text", text: "Allow nothing." }];
  }
  const parts: SentencePart[] = [{ kind: "text", text: "Allow purchases " }];
  const many = document.clauses.length > 1;
  document.clauses.forEach((clause, index) => {
    if (index > 0) parts.push({ kind: "hint", text: ", or " });
    let first = true;
    for (const condition of clause.conditions) {
      if (!first) parts.push({ kind: "hint", text: " and " });
      first = false;
      if (condition.type === "amount") {
        parts.push({
          kind: "comparison",
          text: condition.op === "under" ? "under" : "up to",
        });
        parts.push({ kind: "text", text: " " });
        parts.push({ kind: "money", text: formatCents(condition.cents) });
      } else {
        parts.push({ kind: "text", text: "only at " });
        parts.push({ kind: "shop", text: SHOP_TYPES[condition.shop].words });
      }
    }
    const hasShop = clause.conditions.some((condition) => condition.type === "shop");
    if (!hasShop && many) parts.push({ kind: "text", text: " anywhere" });
  });
  if ("minutes" in document && document.minutes !== undefined) {
    parts.push({ kind: "hint", text: " for " });
    parts.push({ kind: "text", text: "the next " });
    parts.push({ kind: "minutes", text: String(document.minutes) });
    parts.push({ kind: "text", text: " minutes" });
  }
  parts.push({ kind: "text", text: "." });
  return parts;
}