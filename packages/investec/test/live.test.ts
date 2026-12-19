import { describe, expect, it } from "vitest";
import cardsFixture from "./fixtures/cards.json" with { type: "json" };
import { createLiveApi, maskCardNumber, toDitCard, type RawCard } from "../src/live.js";

const RAW_CARDS: RawCard[] = cardsFixture.data.cards;

/** A fake version of the investec-api library client. Never touches the network. */
function fakeLibraryClient() {
  return {
    async getCards() {
      return RAW_CARDS;
    },
  };
}

describe("live client (against a fake library)", () => {
  it("lists cards and keeps only the four allowed fields", async () => {
    const api = createLiveApi(fakeLibraryClient());
    const cards = await api.listCards();
    expect(cards).toHaveLength(1);
    expect(Object.keys(cards[0]!).sort()).toEqual([
      "cardKey",
      "isProgrammable",
      "maskedNumber",
      "status",
    ]);
  });

  it("never carries account fields through", async () => {
    const api = createLiveApi(fakeLibraryClient());
    const cards = await api.listCards();
    const leaked = ["AccountNumber", "AccountId", "EmbossedName", "CardNumber"].filter(
      (field) => field in (cards[0] as object),
    );
    expect(leaked).toEqual([]);
  });

  it("masks the card number to the last 4 digits", () => {
    expect(maskCardNumber("4000000000000000")).toBe("\u2022\u2022\u2022\u2022 0000");
    expect(toDitCard(RAW_CARDS[0]!).maskedNumber).toBe("\u2022\u2022\u2022\u2022 0000");
  });

  it("refuses the four write methods until task 6", async () => {
    const api = createLiveApi(fakeLibraryClient());
    await expect(api.saveCode("x")).rejects.toThrow("not implemented until task 6");
    await expect(api.publishCode("id")).rejects.toThrow("not implemented until task 6");
    await expect(api.getPublishedCode()).rejects.toThrow("not implemented until task 6");
    await expect(
      api.simulate("x", { amountCents: 100, merchantCategoryCode: "5411" }),
    ).rejects.toThrow("not implemented until task 6");
  });
});