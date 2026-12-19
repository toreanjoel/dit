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

  it("saves, publishes and reads a program back", async () => {
    const api = createMockApi();
    expect(await api.getPublishedCode()).toEqual([]);
    const codeId = await api.saveCode("program one");
    expect(await api.getPublishedCode()).toEqual([]); // saving never publishes (R10)
    await api.publishCode(codeId);
    expect(await api.getPublishedCode()).toEqual(["program one"]);
    const second = await api.saveCode("program two");
    expect(await api.getPublishedCode()).toEqual(["program one"]); // not published yet
    await api.publishCode(second);
    expect(await api.getPublishedCode()).toEqual(["program two"]);
  });

  it("refuses an unknown code id", async () => {
    await expect(createMockApi().publishCode("nope")).rejects.toThrow("unknown code id");
  });

  it("simulates a purchase against a program, with the card's decision", async () => {
    const api = createMockApi();
    const program = `
const DIT = {"v":1,"mode":"documents","uploadedAt":0,"default":[{"limit":30000,"mcc":null}],"custom":null};
const read = (authorization) => ({ cents: Number(authorization.centsAmount), mcc: Number(authorization.merchant.category.code) });
const fits = (clause, tx) => (clause.limit === null || tx.cents < clause.limit) && (clause.mcc === null || clause.mcc.includes(tx.mcc));
const decide = (authorization, now) => {
  if (DIT.mode === "open") return true;
  const tx = read(authorization);
  if (!Number.isFinite(tx.cents) || tx.cents <= 0) return false;
  return DIT.default.some((clause) => fits(clause, tx));
};`;
    const approved = await api.simulate(program, { amountCents: 20000, merchantCategoryCode: "5411" });
    expect(approved[0]!.authorizationApproved).toBe(true);
    const declined = await api.simulate(program, { amountCents: 40000, merchantCategoryCode: "5411" });
    expect(declined[0]!.authorizationApproved).toBe(false);
  });

  it("declines and logs when the program is not a card program", async () => {
    const api = createMockApi();
    const [execution] = await api.simulate("not a program", { amountCents: 100, merchantCategoryCode: "5411" });
    expect(execution!.authorizationApproved).toBeNull();
    expect(execution!.logs).toHaveLength(1);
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