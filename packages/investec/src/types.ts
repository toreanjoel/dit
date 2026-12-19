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
  /** ISO date-time of the purchase. Defaults to now. */
  at?: string;
}

/** Read-only and write Investec calls. See docs/SPEC.md sections 6 and 7. */
export interface CardApi {
  /**
   * List the cards on the account, with numbers masked and account fields
   * dropped. The only method that works in task 2.
   *
   * @returns One entry per card, in the order Investec returns them.
   */
  listCards(): Promise<readonly DitCard[]>;
  /**
   * Save a card program without publishing it. Filled in for task 6.
   *
   * @param code The card program to save.
   * @throws Error "not implemented until task 6" for now.
   */
  saveCode(code: string): Promise<void>;
  /**
   * Publish a saved program so the card runs it. Filled in for task 6.
   *
   * @param codeId The id of a saved program.
   * @throws Error "not implemented until task 6" for now.
   */
  publishCode(codeId: string): Promise<void>;
  /**
   * Read back the program the card is running, to check an upload. Filled
   * in for task 6.
   *
   * @throws Error "not implemented until task 6" for now.
   */
  getPublishedCode(): Promise<readonly string[]>;
  /**
   * Run a purchase against a program on Investec's simulator. Filled in for
   * task 6.
   *
   * @param code The program to test.
   * @param purchase The purchase to simulate.
   * @throws Error "not implemented until task 6" for now.
   */
  simulate(code: string, purchase: Purchase): Promise<readonly Record<string, unknown>[]>;
}

/**
 * The error every unfinished CardApi method throws until task 6.
 *
 * @param method The method's name, so the message says which one refused.
 * @returns An Error whose message contains "not implemented until task 6".
 */
export function notImplemented(method: string): Error {
  return new Error(`${method} is not implemented until task 6`);
}