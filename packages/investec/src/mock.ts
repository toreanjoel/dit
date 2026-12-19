// The mock CardApi: a real runtime client with no network. The server runs on
// this later (task 8). The card below is obviously fake.
import type { CardApi, DitCard } from "./types.js";
import { notImplemented } from "./types.js";

/** The one fake card the mock lists. Obviously fake; nothing real lives here. */
const MOCK_CARDS: readonly DitCard[] = [
  {
    cardKey: "mock-card-key-0000-0000-0001",
    maskedNumber: "\u2022\u2022\u2022\u2022 0000",
    isProgrammable: true,
    status: "Active",
  },
];

/**
 * Build a mock CardApi: a real runtime client with no network (SPEC section 15,
 * task 6). The server runs on this in task 8.
 *
 * In task 2 only listCards works. saveCode, publishCode, getPublishedCode and
 * simulate reject with "not implemented until task 6".
 *
 * @returns A CardApi with the same shape as the live one, so the rest of Dit
 *          cannot tell which it is holding.
 */
export function createMockApi(): CardApi {
  return {
    /**
     * List the mock cards. A fresh copy each call, so callers cannot mutate
     * the shared fixture.
     *
     * @returns One fake programmable card.
     */
    async listCards(): Promise<readonly DitCard[]> {
      return MOCK_CARDS.map((card) => ({ ...card }));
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

