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
  CardKey: string;
  CardNumber: string;
  IsProgrammable: boolean;
  Status: string;
  CardTypeCode: string;
  AccountNumber: string;
  AccountId: string;
  EmbossedName: string;
}

/** The part of the library's Client that Dit uses today. */
export interface InvestecClientLike {
  getCards(): Promise<RawCard[]>;
}

/** The environment credentials the live client needs. Base URL is optional. */
export interface LiveClientEnv {
  INVESTEC_CLIENT_ID: string;
  INVESTEC_CLIENT_SECRET: string;
  INVESTEC_API_KEY: string;
  INVESTEC_BASE_URL?: string;
}

/** Mask a card number to its last 4 digits. */
export function maskCardNumber(cardNumber: string): string {
  const last4 = cardNumber.slice(-4);
  return `\u2022\u2022\u2022\u2022 ${last4}`;
}

/** Keep only the four fields Dit is allowed to hold. */
export function toDitCard(raw: RawCard): DitCard {
  return {
    cardKey: raw.CardKey,
    maskedNumber: maskCardNumber(raw.CardNumber),
    isProgrammable: raw.IsProgrammable,
    status: raw.Status,
  };
}

/** Build a live CardApi around any object with getCards(), real or fake. */
export function createLiveApi(client: InvestecClientLike): CardApi {
  return {
    async listCards(): Promise<readonly DitCard[]> {
      const cards = await client.getCards();
      return cards.map(toDitCard);
    },
    async saveCode(): Promise<void> {
      throw notImplemented("saveCode");
    },
    async publishCode(): Promise<void> {
      throw notImplemented("publishCode");
    },
    async getPublishedCode(): Promise<readonly string[]> {
      throw notImplemented("getPublishedCode");
    },
    async simulate(): Promise<readonly Record<string, unknown>[]> {
      throw notImplemented("simulate");
    },
  };
}

/** Build a real library Client from environment credentials. */
export type LiveClient = Awaited<ReturnType<typeof Client.create>>;

export async function createLiveClient(env: LiveClientEnv): Promise<LiveClient> {
  return Client.create(
    env.INVESTEC_CLIENT_ID,
    env.INVESTEC_CLIENT_SECRET,
    env.INVESTEC_API_KEY,
    env.INVESTEC_BASE_URL,
  );
}