// Task 14 tests: the guided default setup (docs/SPEC.md section 8). The two
// starting sentences lead to valid default documents, the typed amount is
// whole cents (RULES.md R12), and the sample purchases are labelled with the
// schema's own shop words.
import { describe, expect, it } from "vitest";
import { Library } from "@dit/schema";
import {
  amountFromInput,
  sampleLine,
  shopWordsFor,
  setupLibrary,
  starterClauses,
} from "../src/setup.js";

describe("guided default setup", () => {
  it("offers the two starting sentences", () => {
    // “Allow nothing.” is an empty clause list (schema.ts).
    expect(starterClauses("nothing", undefined)).toEqual([]);
    expect(starterClauses("under", 80000)).toEqual([
      { conditions: [{ type: "amount", op: "under", cents: 80000 }] },
    ]);
    // “Allow purchases under R___.” is incomplete until the amount is typed.
    expect(starterClauses("under", undefined)).toEqual([]);
  });

  it("reads the typed amount as whole cents (RULES.md R12)", () => {
    expect(amountFromInput("800")).toBe(80000);
    expect(amountFromInput(" 1 ")).toBe(100);
    expect(amountFromInput("")).toBeUndefined();
    expect(amountFromInput("abc")).toBeUndefined();
    expect(amountFromInput("-5")).toBeUndefined();
    expect(amountFromInput("0")).toBeUndefined();
    expect(amountFromInput("200000")).toBeUndefined(); // over the schema's max
  });

  it("builds a library the server accepts", () => {
    const library = setupLibrary(starterClauses("under", 80000), []);
    expect(library.default?.id).toBe("default");
    expect(Library.safeParse(library).success).toBe(true);
    // The empty-clause default is valid too: it means “Allow nothing.”
    expect(Library.safeParse(setupLibrary(starterClauses("nothing", undefined), [])).success).toBe(true);
  });

  it("labels the sample purchases with the schema's shop words", () => {
    expect(shopWordsFor(5411)).toBe("grocery stores");
    expect(shopWordsFor(5812)).toBe("restaurants");
    expect(shopWordsFor(5541)).toBe("fuel stations");
    expect(shopWordsFor(9999)).toBe("MCC 9999");
    expect(sampleLine({ cents: 60000, mcc: 5411, approved: true })).toBe(
      "R600, grocery stores: approved by the default",
    );
    expect(sampleLine({ cents: 5000, mcc: 5812, approved: false })).toBe(
      "R50, restaurants: declined",
    );
  });
});