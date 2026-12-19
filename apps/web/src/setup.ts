// The guided default setup (docs/SPEC.md section 8): the two starting
// sentences, the default document each one leads to, and the labels the
// sample purchases are shown with. The setup runs only while no default is
// saved, because nothing can be uploaded without one (RULES.md R3).
import { SHOP_TYPES, type Clause, type Library, type ShopType } from "@dit/schema";

/** One of the two starting sentences the setup offers. */
export type Starter = "nothing" | "under";

/** The most the schema allows an amount to be, in ZAR cents. */
const MAX_CENTS = 10_000_000;

/**
 * Read the typed amount as whole ZAR cents (RULES R12: money is integer
 * cents). The input is rands, so "800" is 80000 cents.
 *
 * @param value - the raw text of the amount input.
 * @returns the amount in cents, or `undefined` when it is not a whole
 *   number of rands within the schema's limits.
 */
export function amountFromInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const cents = Number(trimmed) * 100;
  if (!Number.isInteger(cents) || cents < 1 || cents > MAX_CENTS) return undefined;
  return cents;
}

/**
 * The clauses one starting sentence leads to.
 *
 * @param starter - "nothing" for “Allow nothing.”, "under" for “Allow
 *   purchases under R___.”.
 * @param cents - the amount in whole cents for "under"; ignored for
 *   "nothing".
 * @returns the default document's clause list: empty for “Allow nothing.”
 *   (schema.ts: an empty clause list means “Allow nothing.”), one amount
 *   clause for “Allow purchases under R___.”.
 */
export function starterClauses(starter: Starter, cents: number | undefined): Clause[] {
  if (starter === "nothing") return [];
  if (cents === undefined) return [];
  return [{ conditions: [{ type: "amount", op: "under", cents }] }];
}

/**
 * The library the guided setup would save: the chosen default document plus
 * whatever custom documents already exist.
 *
 * @param clauses - the clauses the owner chose (from `starterClauses`).
 * @param customs - the saved custom documents, kept as they are.
 * @returns a library shape `PUT /admin/library` accepts.
 */
export function setupLibrary(clauses: Clause[], customs: Library["customs"]): Library {
  return {
    version: 1,
    revision: 0,
    default: { id: "default", kind: "default", name: "Default", clauses },
    customs,
  };
}

/**
 * The sentence words of the shop type a merchant category code belongs to.
 *
 * @param mcc - the merchant category code of the sample purchase.
 * @returns the schema's words for the shop type, or `MCC <code>` when the
 *   code belongs to no known shop type.
 */
export function shopWordsFor(mcc: number): string {
  for (const shop of Object.keys(SHOP_TYPES) as ShopType[]) {
    if (SHOP_TYPES[shop].mccs.includes(mcc)) return SHOP_TYPES[shop].words;
  }
  return `MCC ${mcc}`;
}

/** One sample purchase as `POST /admin/preview` answers it. */
export interface SampleResult {
  /** The purchase amount in ZAR cents. */
  cents: number;
  /** The merchant category code of the shop. */
  mcc: number;
  /** Whether the program on the card would approve it. */
  approved: boolean;
}

/**
 * One sample purchase as the setup shows it, for example
 * “R600, grocery stores: approved by the default”.
 *
 * @param result - the sample purchase and its result.
 * @returns the line of text.
 */
export function sampleLine(result: SampleResult): string {
  const rand = `R${result.cents / 100}`;
  const shop = shopWordsFor(result.mcc);
  return `${rand}, ${shop}: ${result.approved ? "approved by the default" : "declined"}`;
}