import { describe, expect, it } from "vitest";
import { createMockApi } from "../src/mock.js";
import { createCardApi, requiredEnv } from "../src/index.js";

describe("mock client", () => {
  it("lists one fake programmable card", async () => {
    const cards = await createMockApi().listCards();
    expect(cards).toHaveLength(1);
    expect(cards[0]!.isProgrammable).toBe(true);
    expect(cards[0]!.maskedNumber).toContain("0000");
  });

  it("refuses the four write methods until task 6", async () => {
    const api = createMockApi();
    await expect(api.saveCode("x")).rejects.toThrow("not implemented until task 6");
    await expect(api.publishCode("id")).rejects.toThrow("not implemented until task 6");
    await expect(api.getPublishedCode()).rejects.toThrow("not implemented until task 6");
    await expect(
      api.simulate("x", { amountCents: 100, merchantCategoryCode: "5411" }),
    ).rejects.toThrow("not implemented until task 6");
  });
});

describe("createCardApi", () => {
  it("returns the mock in mock mode", async () => {
    const api = await createCardApi("mock");
    expect((await api.listCards()).length).toBeGreaterThan(0);
  });

  it("names every missing credential in live mode", async () => {
    await expect(createCardApi("live", { env: {} })).rejects.toThrow(
      /missing credentials in \.env: INVESTEC_CLIENT_ID, INVESTEC_CLIENT_SECRET, INVESTEC_API_KEY/,
    );
  });

  it("passes when the env has all three", () => {
    expect(() =>
      requiredEnv({
        INVESTEC_CLIENT_ID: "a",
        INVESTEC_CLIENT_SECRET: "b",
        INVESTEC_API_KEY: "c",
      }),
    ).not.toThrow();
  });
});