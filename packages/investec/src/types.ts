/**
 * The one interface every part of Dit uses to talk to Investec.
 *
 * Two implementations exist: live.ts (the real API, via the investec-api
 * library) and mock.ts (no network). createCardApi(mode) in index.ts picks one.
 * All five methods work from task 6 on.
 */

/** A card as Dit sees it. Every account field is dropped before it gets here. */
export interface DitCard {
  /** The card's key. Scripts mask it to the last 4 characters before printing. */
  cardKey: string;
  /** The card number, already masked to the last 4 digits. */
  maskedNumber: string;
  /** Whether card code can be uploaded to this card. */
  isProgrammable: boolean;
  /** The card's status at Investec, e.g. "Active". */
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
  /** The shop's name, when known; the client falls back to "Test Merchant". */
  merchantName?: string;
  /** The shop's city, when known; the client falls back to "Cape Town". */
  merchantCity?: string;
  /** ISO date-time of the purchase. Defaults to now. */
  at?: string;
}

/** Read-only and write Investec calls. See docs/SPEC.md sections 6 and 7. */
export interface CardApi {
  /**
   * List the cards on the account, with numbers masked and account fields
   * dropped.
   *
   * @returns One entry per card, in the order Investec returns them.
   */
  listCards(): Promise<readonly DitCard[]>;
  /**
   * Save a card program without publishing it (SPEC section 6, step 2).
   *
   * @param code The card program to save.
   * @returns The id of the saved program, needed to publish it.
   */
  saveCode(code: string): Promise<string>;
  /**
   * Publish a saved program so the card runs it (SPEC section 6, step 3).
   *
   * @param codeId The id returned by saveCode.
   */
  publishCode(codeId: string): Promise<void>;
  /**
   * Read back the program the card is running, to check an upload
   * (SPEC section 6, step 4).
   *
   * @returns The published program as one string, or an empty list when the
   *          card has nothing published yet.
   */
  getPublishedCode(): Promise<readonly string[]>;
  /**
   * Run a purchase against a program on Investec's simulator
   * (SPEC section 6, "Other calls").
   *
   * @param code The program to test; it is not published by this call.
   * @param purchase The purchase to simulate.
   * @returns The executions the simulator reports for the run.
   */
  simulate(code: string, purchase: Purchase): Promise<readonly Record<string, unknown>[]>;
}