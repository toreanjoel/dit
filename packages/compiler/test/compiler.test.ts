// Task 5 tests: every compiler test in docs/SPEC.md section 6.
import { describe, expect, it } from "vitest";
import { compile, evaluate, readCardData, type UploadTarget } from "../src/index.js";
import { mccsFor, type Library as LibraryType, type SamplePurchaseType } from "@dit/schema";

/** The example library from docs/SPEC.md section 5. */
const exampleLibrary: LibraryType = {
  version: 1,
  revision: 7,
  default: {
    id: "default", name: "Default", kind: "default", code: "---",
    clauses: [
      { conditions: [{ type: "amount", op: "under", cents: 30000 }] },
    ],
  },
  customs: [
    {
      id: "groceries", name: "Groceries", kind: "custom", code: ".-", minutes: 30,
      clauses: [
        {
          conditions: [
            { type: "amount", op: "under", cents: 80000 },
            { type: "shop", shop: "groceries" },
          ],
        },
      ],
    },
    {
      id: "errands", name: "Errands", kind: "custom", code: ".", minutes: 60,
      clauses: [
        {
          conditions: [
            { type: "amount", op: "under", cents: 80000 },
            { type: "shop", shop: "groceries" },
          ],
        },
        {
          conditions: [
            { type: "amount", op: "under", cents: 40000 },
            { type: "shop", shop: "pharmacy" },
          ],
        },
      ],
    },
  ],
};

/** A fixed upload time: 2026-12-19T14:02:00Z, as in the section 6 example. */
const NOW = 1797681720000;

describe("compile", () => {
  it("produces the code from section 6 for the Groceries target", () => {
    const { code } = compile(exampleLibrary, { kind: "custom", id: "groceries" }, NOW);
    expect(code).toContain(
      'const DIT = {"v":1,"mode":"documents","uploadedAt":1797681720000,' +
      '"default":[{"limit":30000,"mcc":null}],' +
      '"custom":{"id":"groceries","clauses":[{"limit":80000,"mcc":[5411,5422,5441,5451,5462,5499]}],' +
      '"expiresAt":1797683520000}};',
    );
  });

  it("is deterministic: the same inputs give byte-identical code", () => {
    const a = compile(exampleLibrary, { kind: "custom", id: "errands" }, NOW);
    const b = compile(exampleLibrary, { kind: "custom", id: "errands" }, NOW);
    expect(a.code).toBe(b.code);
    expect(a.hash).toBe(b.hash);
  });

  it("snapshots the compiled code for each target", () => {
    const targets: UploadTarget[] = [
      { kind: "default" },
      { kind: "custom", id: "groceries" },
      { kind: "custom", id: "errands" },
      { kind: "open" },
    ];
    for (const target of targets) {
      expect({ target, ...compile(exampleLibrary, target, NOW) }).toMatchSnapshot();
    }
  });

  it("throws when the library has no default", () => {
    const library: LibraryType = { ...exampleLibrary, default: null };
    expect(() => compile(library, { kind: "default" }, NOW)).toThrow();
    expect(() => compile(library, { kind: "custom", id: "groceries" }, NOW)).toThrow();
    expect(() => compile(library, { kind: "open" }, NOW)).toThrow();
  });

  it("throws for an unknown custom document", () => {
    expect(() => compile(exampleLibrary, { kind: "custom", id: "nope" }, NOW)).toThrow();
  });

  it("writes the end time from minutes, or from the target on a re-upload", () => {
    const timed = compile(exampleLibrary, { kind: "custom", id: "groceries" }, NOW);
    expect(timed.data.custom?.expiresAt).toBe(NOW + 30 * 60_000);
    const reupload = compile(exampleLibrary, { kind: "custom", id: "groceries", expiresAt: 123 }, NOW);
    expect(reupload.data.custom?.expiresAt).toBe(123);
    const untimed: LibraryType = {
      ...exampleLibrary,
      customs: [{ ...exampleLibrary.customs[0]!, minutes: undefined }],
    };
    const plain = compile(untimed, { kind: "custom", id: "groceries" }, NOW);
    expect(plain.data.custom?.expiresAt).toBeNull();
  });

  it("writes up to as one cent more, and no condition as null", () => {
    const library: LibraryType = {
      ...exampleLibrary,
      default: {
        ...exampleLibrary.default!,
        clauses: [
          { conditions: [{ type: "amount", op: "up_to", cents: 80000 }] },
          { conditions: [{ type: "shop", shop: "fuel" }] },
          { conditions: [] },
        ],
      },
    };
    const { data } = compile(library, { kind: "default" }, NOW);
    expect(data.default).toEqual([
      { limit: 80001, mcc: null },
      { limit: null, mcc: [5541, 5542] },
      { limit: null, mcc: null },
    ]);
  });
});

describe("evaluate", () => {
  /** A sample purchase. */
  const buy = (cents: number, mcc: number): SamplePurchaseType => ({ cents, mcc });

  it("agrees with the table of sample purchases for each target", () => {
    const table: Array<[SamplePurchaseType, boolean, boolean, boolean]> = [
      // [purchase, default target, groceries target, open target]
      [buy(5000, 5411), true, true, true],       // small, grocery: default allows
      [buy(29999, 5812), true, true, true],      // just under R300 anywhere: default allows
      [buy(30000, 5812), false, false, true],    // R300 exactly: "under" declines
      [buy(50000, 5411), false, true, true],     // R500 grocery, timed custom allows
      [buy(50000, 5812), false, false, true],    // R500 restaurant: nothing allows
      [buy(80000, 5411), false, false, true],    // R800 exactly: "under" declines
      [buy(39999, 5812), false, false, true],    // R400 restaurant: nothing allows
    ];
    const groceries = compile(exampleLibrary, { kind: "custom", id: "groceries" }, NOW);
    const errands = compile(exampleLibrary, { kind: "custom", id: "errands" }, NOW);
    const def = compile(exampleLibrary, { kind: "default" }, NOW);
    const open = compile(exampleLibrary, { kind: "open" }, NOW);
    for (const [purchase, wantDefault, wantGroceries, wantOpen] of table) {
      expect(evaluate(def.code, purchase, NOW), `default ${purchase.cents}@${purchase.mcc}`).toBe(wantDefault);
      expect(evaluate(groceries.code, purchase, NOW), `groceries ${purchase.cents}@${purchase.mcc}`).toBe(wantGroceries);
      expect(evaluate(open.code, purchase, NOW), `open ${purchase.cents}@${purchase.mcc}`).toBe(wantOpen);
    }
    // Errands: R800 grocery and R400 pharmacy under the custom, inside its 60 minutes.
    expect(evaluate(errands.code, buy(50000, 5411), NOW)).toBe(true);
    expect(evaluate(errands.code, buy(39999, 5912), NOW)).toBe(true);
    expect(evaluate(errands.code, buy(40000, 5912), NOW)).toBe(false);
    expect(evaluate(errands.code, buy(39999, 5812), NOW)).toBe(false);
  });

  it("checks the expiry on the card: approved one ms before, declined at the end", () => {
    const { code, data } = compile(exampleLibrary, { kind: "custom", id: "groceries" }, NOW);
    const expiresAt = data.custom!.expiresAt!;
    const groceryBuy = buy(50000, 5411);
    const defaultBuy = buy(20000, 5812);
    expect(evaluate(code, groceryBuy, expiresAt - 1)).toBe(true);
    expect(evaluate(code, groceryBuy, expiresAt)).toBe(false);
    expect(evaluate(code, groceryBuy, expiresAt + 60_000)).toBe(false);
    // The default still allows its own purchase at both times.
    expect(evaluate(code, defaultBuy, expiresAt - 1)).toBe(true);
    expect(evaluate(code, defaultBuy, expiresAt)).toBe(true);
  });

  it("approves everything in the open program", () => {
    const { code } = compile(exampleLibrary, { kind: "open" }, NOW);
    expect(evaluate(code, buy(1, 9999), NOW)).toBe(true);
    expect(evaluate(code, buy(10_000_000, 123), NOW)).toBe(true);
  });

  it("declines everything for an empty default with no custom document", () => {
    const library: LibraryType = { ...exampleLibrary, default: { ...exampleLibrary.default!, clauses: [] } };
    const { code } = compile(library, { kind: "default" }, NOW);
    expect(evaluate(code, buy(5000, 5411), NOW)).toBe(false);
    expect(evaluate(code, buy(30000, 5812), NOW)).toBe(false);
  });

  it("declines malformed input: missing merchant or non-numeric amount", () => {
    const { code } = compile(exampleLibrary, { kind: "default" }, NOW);
    const missingMerchant = { centsAmount: "5000" } as unknown as SamplePurchaseType;
    const badAmount = { centsAmount: "abc", merchant: { category: { code: "5411" } } } as unknown as SamplePurchaseType;
    const missingCode = { centsAmount: "5000", merchant: { category: {} } } as unknown as SamplePurchaseType;
    expect(evaluate(code, missingMerchant, NOW)).toBe(false);
    expect(evaluate(code, badAmount, NOW)).toBe(false);
    expect(evaluate(code, missingCode, NOW)).toBe(false);
  });
});

describe("readCardData", () => {
  it("round-trips the data that compile returned", () => {
    for (const target of [
      { kind: "default" },
      { kind: "custom", id: "groceries" },
      { kind: "open" },
    ] as UploadTarget[]) {
      const { code, data } = compile(exampleLibrary, target, NOW);
      expect(readCardData(code)).toEqual(data);
    }
  });

  it("returns null for code that is not Dit's", () => {
    expect(readCardData("const other = 1;")).toBeNull();
    expect(readCardData("const DIT = not json;")).toBeNull();
    expect(readCardData('const DIT = {"v":2};')).toBeNull();
    expect(readCardData("")).toBeNull();
  });
});

describe("property: compiled code agrees with the documents", () => {
  /** A seeded random number generator, so failures can be reproduced. */
  function rng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const shops = ["groceries", "restaurants", "fuel", "transport", "pharmacy"] as const;

  /** Build one random clause. */
  function randomClause(random: () => number): LibraryType["customs"][number]["clauses"][number] {
    const conditions: LibraryType["customs"][number]["clauses"][number]["conditions"] = [];
    if (random() < 0.8) {
      conditions.push({
        type: "amount",
        op: random() < 0.5 ? "under" : "up_to",
        cents: 1 + Math.floor(random() * 100_000),
      });
    }
    if (random() < 0.5) {
      conditions.push({ type: "shop", shop: shops[Math.floor(random() * shops.length)]! });
    }
    if (conditions.length === 0) {
      conditions.push({ type: "amount", op: "under", cents: 1 });
    }
    return { conditions };
  }

  /** Build one random valid library. */
  function randomLibrary(random: () => number): LibraryType {
    const clauseCount = Math.floor(random() * 3);
    const customs = [];
    for (let i = 0; i < Math.floor(random() * 3); i += 1) {
      customs.push({
        id: `doc-${i}`,
        name: `Doc ${i}`,
        kind: "custom" as const,
        minutes: random() < 0.5 ? 1 + Math.floor(random() * 240) : undefined,
        clauses: Array.from({ length: 1 + Math.floor(random() * 2) }, () => randomClause(random)),
      });
    }
    return {
      version: 1,
      revision: 0,
      default: {
        id: "default", name: "Default", kind: "default",
        clauses: Array.from({ length: clauseCount }, () => randomClause(random)),
      },
      customs,
    };
  }

  /** Decide one purchase straight from the documents, without compiling. */
  function documentApproves(
    library: LibraryType,
    target: UploadTarget,
    expiresAt: number | null,
    now: number,
    purchase: SamplePurchaseType,
  ): boolean {
    if (target.kind === "open") return true;
    const fits = (clause: LibraryType["customs"][number]["clauses"][number]): boolean =>
      clause.conditions.every((condition) => {
        if (condition.type === "amount") {
          return condition.op === "under"
            ? purchase.cents < condition.cents
            : purchase.cents <= condition.cents;
        }
        return mccsFor(condition.shop).includes(purchase.mcc);
      });
    if (library.default!.clauses.some(fits)) return true;
    if (target.kind !== "custom") return false;
    if (expiresAt !== null && now >= expiresAt) return false;
    const document = library.customs.find((doc) => doc.id === target.id)!;
    return document.clauses.some(fits);
  }

  it("agrees on random libraries and random purchases", () => {
    const random = rng(20261219);
    const mccs = [1, 5411, 5541, 5812, 5912, 4111, 9999];
    for (let run = 0; run < 200; run += 1) {
      const library = randomLibrary(random);
      const now = 1797681720000 + Math.floor(random() * 1_000_000);
      const useCustom = library.customs.length > 0 && random() < 0.7;
      const target: UploadTarget = useCustom
        ? { kind: "custom", id: library.customs[Math.floor(random() * library.customs.length)]!.id }
        : random() < 0.2
          ? { kind: "open" }
          : { kind: "default" };
      const { code, data } = compile(library, target, now);
      const purchase: SamplePurchaseType = {
        cents: 1 + Math.floor(random() * 120_000),
        mcc: mccs[Math.floor(random() * mccs.length)]!,
      };
      const expected = documentApproves(library, target, data.custom?.expiresAt ?? null, now, purchase);
      expect(evaluate(code, purchase, now), `run ${run}: ${JSON.stringify({ target, purchase, now })}`).toBe(expected);
    }
  });
});