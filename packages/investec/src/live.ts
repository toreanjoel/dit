// The live CardApi: wraps the investec-api library (pinned to an exact version).
// Tests pass a fake version of the library, so nothing here touches the network
// unless you hand it a real Client.
import investecApi from "investec-api";
import type { CardApi, DitCard, Purchase } from "./types.js";

const { Client } = investecApi;

/**
 * The raw card shape the library returns. A superset of what Dit keeps:
 * AccountNumber, AccountId and EmbossedName are dropped in toDitCard below
 * so they never reach the rest of the code.
 */
export interface RawCard {
  /** The card's unique key. */
  CardKey: string;
  /** The full card number. Never leave this package unmasked. */
  CardNumber: string;
  /** Whether card code can be uploaded to this card. */
  IsProgrammable: boolean;
  /** The card's status at Investec, e.g. "Active". */
  Status: string;
  /** Investec's card type code. */
  CardTypeCode: string;
  /** The account the card draws on. Dropped by toDitCard. */
  AccountNumber: string;
  /** Investec's account id. Dropped by toDitCard. */
  AccountId: string;
  /** The name embossed on the card. Dropped by toDitCard. */
  EmbossedName: string;
}

/**
 * A saved or published program, as the library returns it. Dit keeps only
 * the id and the code text.
 */
export interface RawCardCode {
  /** The id of the saved program, needed to publish it. */
  codeId: string;
  /** The program text. */
  code: string;
}

/**
 * The purchase fields the library's simulate endpoint takes, exactly as
 * Investec's Cards API guide writes them (recorded in KNOWLEDGE.md). The
 * library forwards this object as the request body untouched, so the extra
 * fields it does not model still reach the API.
 */
export interface RawSimulateInput {
  /** The whole card program as one string. Not an id. */
  simulationcode: string;
  /** The purchase amount in cents, as a string. */
  centsAmount: string;
  /** The currency; Dit only supports ZAR. */
  currencyCode: string;
  /** The merchant category code, as a number. */
  merchantCode: number;
  /** The merchant's name. */
  merchantName: string;
  /** The merchant's city. */
  merchantCity: string;
  /** The country; Dit only supports ZA. */
  countryCode: string;
  /** Room for any field the library models that this interface does not. */
  [key: string]: unknown;
}

/**
 * The shape of the library's own simulate model: its field is "code", while
 * Investec's guide calls it "simulationcode". The library forwards the input
 * object untouched, so Dit sends the guide's body and this type only exists
 * so the real library Card still fits the interface below.
 */
export type RawSimulateLibraryInput = { code: string };

/**
 * The part of the library's Card that Dit uses for writes. The real library
 * Card satisfies this; tests pass a fake with recorded calls.
 */
export interface InvestecCardLike extends RawCard {
  /**
   * Save a program without publishing it.
   *
   * @param code The program text.
   * @returns The saved program with its id.
   */
  updateSavedCode(code: string): Promise<RawCardCode>;
  /**
   * Make a saved program live.
   *
   * @param codeId The id returned by updateSavedCode.
   * @returns The published program.
   */
  publishSavedCode(codeId: string, code?: string): Promise<RawCardCode>;
  /**
   * Read the program the card is running.
   *
   * @returns The published program.
   */
  getPublishedCode(): Promise<RawCardCode>;
  /**
   * Run one purchase against a program on the simulator.
   *
   * @param input The purchase and the program.
   * @returns The executions the simulator reports.
   */
  simulateFunctionExecution(input: RawSimulateInput | RawSimulateLibraryInput): Promise<readonly unknown[]>;
}

/** The part of the library's Client that Dit uses. */
export interface InvestecClientLike {
  /**
   * Fetch every card on the account.
   *
   * @returns The cards, exactly as the library returns them.
   */
  getCards(): Promise<InvestecCardLike[]>;
}

/** The environment credentials the live client needs. Base URL is optional. */
export interface LiveClientEnv {
  /** The OAuth client id from Investec. */
  INVESTEC_CLIENT_ID: string;
  /** The OAuth client secret. Never logged or printed. */
  INVESTEC_CLIENT_SECRET: string;
  /** The Investec API key header value. Never logged or printed. */
  INVESTEC_API_KEY: string;
  /** Override the API base URL. Defaults to the library's production URL. */
  INVESTEC_BASE_URL?: string;
}

/**
 * Mask a card number so only the last 4 digits stay readable.
 *
 * @param cardNumber The full card number.
 * @returns Four bullets, a space, then the last 4 digits, e.g. "•••• 1234".
 */
export function maskCardNumber(cardNumber: string): string {
  const last4 = cardNumber.slice(-4);
  return `\u2022\u2022\u2022\u2022 ${last4}`;
}

/**
 * Reduce a raw library card to the four fields Dit is allowed to hold.
 * AccountNumber, AccountId and EmbossedName are dropped here and never
 * reach the rest of the code (RULES.md R18).
 *
 * @param raw The card exactly as the library returned it.
 * @returns A DitCard with a masked number. The card key stays full so
 *          scripts/validate can mask it for display.
 */
export function toDitCard(raw: RawCard): DitCard {
  return {
    cardKey: raw.CardKey,
    maskedNumber: maskCardNumber(raw.CardNumber),
    isProgrammable: raw.IsProgrammable,
    status: raw.Status,
  };
}

/**
 * Find the card Dit writes to: the first programmable card on the account.
 *
 * @param client The library client, or a fake version of it in tests.
 * @returns The programmable card, with its write methods.
 * @throws Error when the account has no programmable card.
 */
async function programmableCard(client: InvestecClientLike): Promise<InvestecCardLike> {
  const cards = await client.getCards();
  const card = cards.find((candidate) => candidate.IsProgrammable);
  if (card === undefined) {
    throw new Error("no programmable card on the account");
  }
  return card;
}

/**
 * Build a live CardApi around any object with getCards(), real or fake.
 * The write methods follow the upload sequence in SPEC section 6: save,
 * publish, read back. The card is chosen as the first programmable one.
 *
 * @param client The library client, or a fake version of it in tests.
 * @returns A CardApi whose calls all go through the client.
 */
export function createLiveApi(client: InvestecClientLike): CardApi {
  return {
    /**
     * List the cards on the account, masked and stripped of account fields.
     *
     * @returns One DitCard per card the library reports.
     */
    async listCards(): Promise<readonly DitCard[]> {
      const cards = await client.getCards();
      return cards.map(toDitCard);
    },
    /**
     * Save a program without publishing it.
     *
     * @param code The card program to save.
     * @returns The id of the saved program.
     */
    async saveCode(code: string): Promise<string> {
      const card = await programmableCard(client);
      const saved = await card.updateSavedCode(code);
      return saved.codeId;
    },
    /**
     * Publish a saved program so the card runs it.
     *
     * @param codeId The id returned by saveCode.
     */
    async publishCode(codeId: string): Promise<void> {
      const card = await programmableCard(client);
      await card.publishSavedCode(codeId);
    },
    /**
     * Read back the program the card is running.
     *
     * @returns The published program as one string, or empty when nothing
     *          is published yet.
     */
    async getPublishedCode(): Promise<readonly string[]> {
      const card = await programmableCard(client);
      const published = await card.getPublishedCode();
      return published.code ? [published.code] : [];
    },
    /**
     * Run a purchase against a program on Investec's simulator.
     *
     * @param code The program to test; it is not published by this call.
     * @param purchase The purchase to simulate.
     * @returns The executions the simulator reports for the run.
     */
    async simulate(code: string, purchase: Purchase): Promise<readonly Record<string, unknown>[]> {
      const card = await programmableCard(client);
      const executions = await card.simulateFunctionExecution({
        // Investec's guide calls the program field "simulationcode", not an id.
        simulationcode: code,
        centsAmount: String(purchase.amountCents),
        currencyCode: "zar",
        merchantCode: Number(purchase.merchantCategoryCode),
        merchantName: purchase.merchantName ?? "Test Merchant",
        // The simulator needs a city and a country; Dit only trades in ZAR.
        merchantCity: purchase.merchantCity ?? "Cape Town",
        countryCode: "ZA",
      });
      return executions as readonly Record<string, unknown>[];
    },
  };
}

/** The library's Client type, as returned by Client.create. */
export type LiveClient = Awaited<ReturnType<typeof Client.create>>;

/**
 * Build a real library Client from environment credentials. This is the only
 * place a live token is obtained; credentials come from .env and are never
 * written anywhere else (RULES.md R14).
 *
 * @param env The credentials, usually from requiredEnv(process.env).
 * @returns An authenticated library Client.
 * @throws Whatever the library throws when the credentials are rejected.
 */
export async function createLiveClient(env: LiveClientEnv): Promise<LiveClient> {
  return Client.create(
    env.INVESTEC_CLIENT_ID,
    env.INVESTEC_CLIENT_SECRET,
    env.INVESTEC_API_KEY,
    env.INVESTEC_BASE_URL,
  );
}