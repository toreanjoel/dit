import { describe, expect, it } from "vitest";
import cardsFixture from "./fixtures/cards.json" with { type: "json" };
import {
  createLiveApi,
  maskCardNumber,
  toDitCard,
  type InvestecCardLike,
  type RawCard,
  type RawSimulateInput,
} from "../src/live.js";

const RAW_CARDS: RawCard[] = cardsFixture.data.cards;

/** Calls recorded by the fake card, so the tests can check the mapping. */
interface Calls {
  saved: string[];
  published: string[];
  simulated: RawSimulateInput[];
}

/**
 * A fake version of the library's Card: the read fields from the fixture plus
 * write methods that record what they were called with. Never touches network.
 *
 * @param calls The recorder shared by the fake card under test.
 * @returns A card the live client can write through.
 */
function fakeCard(calls: Calls): InvestecCardLike {
  return {
    ...RAW_CARDS[0]!,
    async updateSavedCode(code: string) {
      calls.saved.push(code);
      return { codeId: "code-id-1", code };
    },
    async publishSavedCode(codeId: string) {
      calls.published.push(codeId);
      return { codeId, code: "published" };
    },
    async getPublishedCode() {
      return { codeId: "code-id-1", code: "published" };
    },
    async simulateFunctionExecution(input: RawSimulateInput) {
      calls.simulated.push(input);
      return [{ authorizationApproved: true }];
    },
  };
}

/**
 * A fake version of the investec-api library client. Never touches the network.
 *
 * @returns The client under test and the recorder for its calls.
 */
function fakeLibraryClient() {
  const calls: Calls = { saved: [], published: [], simulated: [] };
  const card = fakeCard(calls);
  return {
    calls,
    client: {
      async getCards() {
        return [card];
      },
    },
  };
}

describe("live client (against a fake library)", () => {
  it("lists cards and keeps only the four allowed fields", async () => {
    const api = createLiveApi(fakeLibraryClient().client);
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
    const api = createLiveApi(fakeLibraryClient().client);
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

  it("saveCode saves the program and returns its id", async () => {
    const fake = fakeLibraryClient();
    const api = createLiveApi(fake.client);
    const codeId = await api.saveCode("const DIT = {};");
    expect(codeId).toBe("code-id-1");
    expect(fake.calls.saved).toEqual(["const DIT = {};"]);
  });

  it("publishCode publishes by id", async () => {
    const fake = fakeLibraryClient();
    const api = createLiveApi(fake.client);
    await api.publishCode("code-id-1");
    expect(fake.calls.published).toEqual(["code-id-1"]);
  });

  it("getPublishedCode reads the program back as one string", async () => {
    const api = createLiveApi(fakeLibraryClient().client);
    expect(await api.getPublishedCode()).toEqual(["published"]);
  });

  it("simulate maps the purchase onto the simulator payload", async () => {
    const fake = fakeLibraryClient();
    const api = createLiveApi(fake.client);
    const executions = await api.simulate("code", {
      amountCents: 12345,
      merchantCategoryCode: "5411",
    });
    expect(executions).toEqual([{ authorizationApproved: true }]);
    expect(fake.calls.simulated).toEqual([
      {
        simulationcode: "code",
        centsAmount: "12345",
        currencyCode: "zar",
        merchantCode: 5411,
        merchantName: "Test Merchant",
        merchantCity: "Cape Town",
        countryCode: "ZA",
      },
    ]);
  });

  it("simulate carries the purchase's merchant name and city when it has them", async () => {
    const fake = fakeLibraryClient();
    const api = createLiveApi(fake.client);
    await api.simulate("code", {
      amountCents: 5050,
      merchantCategoryCode: "5462",
      merchantName: "The Coders Bakery",
      merchantCity: "Durban",
    });
    expect(fake.calls.simulated[0]!.merchantName).toBe("The Coders Bakery");
    expect(fake.calls.simulated[0]!.merchantCity).toBe("Durban");
  });

  it("refuses writes when the account has no programmable card", async () => {
    const blocked = { ...fakeCard({ saved: [], published: [], simulated: [] }), IsProgrammable: false };
    const api = createLiveApi({ async getCards() { return [blocked]; } });
    await expect(api.saveCode("x")).rejects.toThrow("no programmable card");
    await expect(api.publishCode("id")).rejects.toThrow("no programmable card");
    await expect(api.getPublishedCode()).rejects.toThrow("no programmable card");
    await expect(
      api.simulate("x", { amountCents: 100, merchantCategoryCode: "5411" }),
    ).rejects.toThrow("no programmable card");
  });
});