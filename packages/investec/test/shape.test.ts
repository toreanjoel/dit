// The mock and the live client must return the same shape from listCards,
// so the rest of Dit cannot tell which one it is holding.
import { describe, expect, it } from "vitest";
import cardsFixture from "./fixtures/cards.json" with { type: "json" };
import { createLiveApi, type InvestecCardLike } from "../src/live.js";
import { createMockApi } from "../src/mock.js";

function fakeLibraryClient(): { getCards(): Promise<InvestecCardLike[]> } {
  const cards = cardsFixture.data.cards.map((card) => ({
    ...card,
    async updateSavedCode(code: string) { return { codeId: "id", code }; },
    async publishSavedCode(codeId: string) { return { codeId, code: "" }; },
    async getPublishedCode() { return { codeId: "id", code: "" }; },
    async simulateFunctionExecution() { return []; },
  }));
  return { async getCards() { return cards; } };
}

describe("mock and live return the same shape", () => {
  it("have identical keys on every card", async () => {
    const live = await createLiveApi(fakeLibraryClient()).listCards();
    const mock = await createMockApi().listCards();
    expect(live).toHaveLength(mock.length);
    for (const [i, card] of mock.entries()) {
      expect(Object.keys(card).sort()).toEqual(Object.keys(live[i]!).sort());
    }
  });

  it("have the same value types", async () => {
    const live = (await createLiveApi(fakeLibraryClient()).listCards())[0]!;
    const mock = (await createMockApi().listCards())[0]!;
    for (const key of Object.keys(mock) as (keyof typeof mock)[]) {
      expect(typeof mock[key]).toBe(typeof live[key]);
    }
  });
});