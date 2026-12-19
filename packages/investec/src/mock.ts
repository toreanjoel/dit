// The mock CardApi: a real runtime client with no network. The server runs on
// this later (task 8). The card below is obviously fake.
import type { CardApi, DitCard } from "./types.js";
import { notImplemented } from "./types.js";

const MOCK_CARDS: readonly DitCard[] = [
  {
    cardKey: "mock-card-key-0000-0000-0001",
    maskedNumber: "\u2022\u2022\u2022\u2022 0000",
    isProgrammable: true,
    status: "Active",
  },
];

/** Build a mock CardApi. listCards returns one fake card; nothing else does. */
export function createMockApi(): CardApi {
  return {
    async listCards(): Promise<readonly DitCard[]> {
      return MOCK_CARDS.map((card) => ({ ...card }));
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

