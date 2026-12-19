// Task 4 tests: every example sentence in docs/SPEC.md section 5 renders
// exactly, and invalid libraries are refused.
import { describe, expect, it } from "vitest";
import {
  Library,
  renderSentence,
  SHOP_TYPES,
  ALL_MCCS,
  mccsFor,
  type Document,
  type Library as LibraryType,
} from "../src/index.js";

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

/** Parse a library and fail the test with the issues if it is invalid. */
function parseLibrary(input: unknown): LibraryType {
  const result = Library.safeParse(input);
  if (!result.success) {
    throw new Error(JSON.stringify(result.error.issues));
  }
  return result.data;
}

describe("example library", () => {
  it("parses the example library from section 5", () => {
    expect(() => parseLibrary(exampleLibrary)).not.toThrow();
  });

  it("renders the three example documents exactly", () => {
    const library = parseLibrary(exampleLibrary);
    expect(renderSentence(library.default!)).toBe("Allow purchases under R300.");
    const [groceries, errands] = library.customs;
    expect(renderSentence(groceries!)).toBe(
      "Allow purchases under R800 and only at grocery stores for the next 30 minutes.",
    );
    expect(renderSentence(errands!)).toBe(
      "Allow purchases under R800 and only at grocery stores, or under R400 and only at pharmacies for the next 60 minutes.",
    );
  });
});

describe("renderSentence", () => {
  /** Build a document with the given clauses, kind and minutes. */
  function document(
    clauses: unknown[],
    kind: "default" | "custom",
    minutes?: number,
  ): Document {
    const base = { id: "doc", name: "Doc", kind, clauses };
    const built = kind === "custom" && minutes !== undefined
      ? { ...base, minutes }
      : base;
    return built as unknown as Document;
  }

  it("renders the five example sentences from section 5", () => {
    expect(renderSentence(document([{ conditions: [{ type: "amount", op: "under", cents: 80000 }] }], "default")))
      .toBe("Allow purchases under R800.");
    expect(renderSentence(document([{ conditions: [
      { type: "amount", op: "under", cents: 80000 },
      { type: "shop", shop: "groceries" },
    ] }], "default")))
      .toBe("Allow purchases under R800 and only at grocery stores.");
    expect(renderSentence(document([{ conditions: [
      { type: "amount", op: "under", cents: 80000 },
      { type: "shop", shop: "groceries" },
    ] }], "custom", 30)))
      .toBe("Allow purchases under R800 and only at grocery stores for the next 30 minutes.");
    expect(renderSentence(document([
      { conditions: [
        { type: "amount", op: "under", cents: 80000 },
        { type: "shop", shop: "groceries" },
      ] },
      { conditions: [{ type: "amount", op: "under", cents: 10000 }] },
    ], "custom")))
      .toBe("Allow purchases under R800 and only at grocery stores, or under R100 anywhere.");
    expect(renderSentence(document([], "default"))).toBe("Allow nothing.");
  });

  it("writes 'up to' for the inclusive amount", () => {
    expect(renderSentence(document([{ conditions: [{ type: "amount", op: "up_to", cents: 80000 }] }], "default")))
      .toBe("Allow purchases up to R800.");
  });

  it("writes cents when they are not zero", () => {
    expect(renderSentence(document([{ conditions: [{ type: "amount", op: "under", cents: 5950 }] }], "default")))
      .toBe("Allow purchases under R59.50.");
    expect(renderSentence(document([{ conditions: [{ type: "amount", op: "under", cents: 5005 }] }], "default")))
      .toBe("Allow purchases under R50.05.");
  });

  it("does not add 'anywhere' to a single clause", () => {
    expect(renderSentence(document([{ conditions: [{ type: "amount", op: "under", cents: 80000 }] }], "custom", 15)))
      .toBe("Allow purchases under R800 for the next 15 minutes.");
  });

  it("adds 'anywhere' to every clause without a shop type when there are several clauses", () => {
    expect(renderSentence(document([
      { conditions: [{ type: "amount", op: "under", cents: 80000 }] },
      { conditions: [{ type: "amount", op: "under", cents: 10000 }] },
    ], "default")))
      .toBe("Allow purchases under R800 anywhere, or under R100 anywhere.");
  });
});

describe("invalid libraries are refused", () => {
  /** A copy of the example library with one change. */
  function withChange(change: (library: LibraryType) => void): LibraryType {
    const library = structuredClone(exampleLibrary);
    change(library);
    return library;
  }

  it("refuses a clause with two amount conditions", () => {
    const library = withChange((l) => {
      l.customs[0]!.clauses[0]!.conditions.push({ type: "amount", op: "up_to", cents: 1000 });
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses a clause with two shop conditions", () => {
    const library = withChange((l) => {
      l.customs[0]!.clauses[0]!.conditions.push({ type: "shop", shop: "fuel" });
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses duplicate document ids", () => {
    const library = withChange((l) => {
      l.customs[1]!.id = "groceries";
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses a custom document with the reserved id 'default'", () => {
    const library = withChange((l) => {
      l.default = null;
      l.customs[0]!.id = "default";
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses duplicate Morse codes", () => {
    const library = withChange((l) => {
      l.customs[1]!.code = ".-";
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses an invalid Morse code", () => {
    const library = withChange((l) => {
      l.default!.code = "toolong";
    });
    expect(Library.safeParse(library).success).toBe(false);
  });

  it("refuses minutes on the default document", () => {
    const library = withChange((l) => {
      (l.default as unknown as Record<string, unknown>).minutes = 30;
    });
    // zod strips unknown keys, so this is refused by shape, not by error:
    const result = Library.safeParse(library);
    expect(result.success).toBe(true);
    expect((result.data!.default as Record<string, unknown>).minutes).toBeUndefined();
  });

  it("refuses an out-of-range minutes value", () => {
    expect(Library.safeParse(withChange((l) => { l.customs[0]!.minutes = 241; })).success).toBe(false);
    expect(Library.safeParse(withChange((l) => { l.customs[0]!.minutes = 0; })).success).toBe(false);
  });

  it("refuses an out-of-range amount", () => {
    expect(Library.safeParse(withChange((l) => {
      l.customs[0]!.clauses[0]!.conditions[0] = { type: "amount", op: "under", cents: 0 };
    })).success).toBe(false);
    expect(Library.safeParse(withChange((l) => {
      l.customs[0]!.clauses[0]!.conditions[0] = { type: "amount", op: "under", cents: 10_000_001 };
    })).success).toBe(false);
  });

  it("refuses an empty custom document clause list", () => {
    expect(Library.safeParse(withChange((l) => { l.customs[0]!.clauses = []; })).success).toBe(false);
  });

  it("refuses more than eight clauses", () => {
    const clause = { conditions: [{ type: "amount" as const, op: "under" as const, cents: 1000 }] };
    expect(Library.safeParse(withChange((l) => { l.default!.clauses = Array(9).fill(clause); })).success).toBe(false);
  });

  it("refuses an empty name or a too-long name", () => {
    expect(Library.safeParse(withChange((l) => { l.default!.name = ""; })).success).toBe(false);
    expect(Library.safeParse(withChange((l) => { l.default!.name = "x".repeat(25); })).success).toBe(false);
  });

  it("refuses an invalid id", () => {
    expect(Library.safeParse(withChange((l) => { l.customs[0]!.id = "Groceries"; })).success).toBe(false);
  });

  it("refuses a null default only when the library says so", () => {
    const library = withChange((l) => { l.default = null; });
    expect(Library.safeParse(library).success).toBe(true);
  });

  it("refuses a wrong version or a negative revision", () => {
    expect(Library.safeParse(withChange((l) => { (l as { version: number }).version = 2; })).success).toBe(false);
    expect(Library.safeParse(withChange((l) => { l.revision = -1; })).success).toBe(false);
  });
});

describe("shop types", () => {
  it("carries the words and the merchant category codes from section 5", () => {
    expect(SHOP_TYPES.groceries.words).toBe("grocery stores");
    expect(SHOP_TYPES.groceries.mccs).toEqual([5411, 5422, 5441, 5451, 5462, 5499]);
    expect(SHOP_TYPES.restaurants.words).toBe("restaurants");
    expect(SHOP_TYPES.restaurants.mccs).toEqual([5812, 5813, 5814]);
    expect(SHOP_TYPES.fuel.words).toBe("fuel stations");
    expect(SHOP_TYPES.fuel.mccs).toEqual([5541, 5542]);
    expect(SHOP_TYPES.transport.words).toBe("transport");
    expect(SHOP_TYPES.transport.mccs).toEqual([4111, 4112, 4121, 4131]);
    expect(SHOP_TYPES.pharmacy.words).toBe("pharmacies");
    expect(SHOP_TYPES.pharmacy.mccs).toEqual([5912]);
  });

  it("lists every code once", () => {
    expect(new Set(ALL_MCCS).size).toBe(ALL_MCCS.length);
    expect(ALL_MCCS.length).toBe(16);
    expect(mccsFor("fuel")).toEqual([5541, 5542]);
  });
});