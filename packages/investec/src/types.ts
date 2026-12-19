/**
 * The one interface every part of Dit uses to talk to Investec.
 *
 * Two implementations exist: live.ts (the real API, via the investec-api
 * library) and mock.ts (no network). createCardApi(mode) in index.ts picks one.
 * Only listCards works in task 2; the other four are filled in for task 6.
 */

/** A card as Dit sees it. Every account field is dropped before it gets here. */
export interface DitCard {
  /** The card's key. Scripts mask it to the last 4 characters before printing. */
  cardKey: string;
  /** The card number, already masked to the last 4 digits. */
  maskedNumber: string;
  isProgrammable: boolean;
  status: string;
}

/**
 * A purchase to simulate. The mapping onto the Investec payload (and onto the
 * `authorization` fields in KNOWLEDGE.md) happens in task 6.
 */
export interface Purchase {
  /** Purchase amount in cents. */
  amountCents: number;
  /** The shop's category code, as Investec calls it. */
  merchantCategoryCode: string;
  /** ISO date-time of the purchase. Defaults to now. */
  at?: string;
}

/** Read-only and write Investec calls. See docs/SPEC.md sections 6 and 7. */
export interface CardApi {
  listCards(): Promise<readonly DitCard[]>;
  saveCode(code: string): Promise<void>;
  publishCode(codeId: string): Promise<void>;
  getPublishedCode(): Promise<readonly string[]>;
  simulate(code: string, purchase: Purchase): Promise<readonly Record<string, unknown>[]>;
}

/** The error every unfinished method throws until task 6. */
export function notImplemented(method: string): Error {
  return new Error(`${method} is not implemented until task 6`);
}