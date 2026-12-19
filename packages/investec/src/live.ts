// The live CardApi: wraps the investec-api library (pinned to an exact version).
// Tests pass a fake version of the library, so nothing here touches the network
// unless you hand it a real Client.
import investecApi from "investec-api";
import type { CardApi, DitCard } from "./types.js";
import { notImplemented } from "./types.js";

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

/** The part of the library's Client that Dit uses today. */
export interface InvestecClientLike {
  /**
   * Fetch every card on the account.
   *
   * @returns The raw cards, exactly as the library returns them.
   */
  getCards(): Promise<RawCard[]>;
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
 * Build a live CardApi around any object with getCards(), real or fake.
 *
 * In task 2 only listCards works. saveCode, publishCode, getPublishedCode
 * and simulate reject with "not implemented until task 6" (SPEC section 15).
 *
 * @param client The library client, or a fake version of it in tests.
 * @returns A CardApi whose reads go through the client and whose writes throw.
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
    /** @throws Error "not implemented until task 6". */
    async saveCode(): Promise<void> {
      throw notImplemented("saveCode");
    },
    /** @throws Error "not implemented until task 6". */
    async publishCode(): Promise<void> {
      throw notImplemented("publishCode");
    },
    /** @throws Error "not implemented until task 6". */
    async getPublishedCode(): Promise<readonly string[]> {
      throw notImplemented("getPublishedCode");
    },
    /** @throws Error "not implemented until task 6". */
    async simulate(): Promise<readonly Record<string, unknown>[]> {
      throw notImplemented("simulate");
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