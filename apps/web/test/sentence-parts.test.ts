// Task 14 tests: the coloured parts of a sentence spell out exactly what the
// schema renderer writes, for every example in SPEC section 5.
import { describe, expect, it } from "vitest";
import { renderSentence, type Library } from "@dit/schema";
import { sentenceParts } from "../src/sentence-parts.js";

/** The example library from docs/SPEC.md section 5. */
const example: Library = {
  version: 1,
  revision: 7,
  default: {
    id: "default", name: "Default", kind: "default", code: "---",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 30000 }] }],
  },
  customs: [
    {
      id: "groceries", name: "Groceries", kind: "custom", code: ".-", minutes: 30,
      clauses: [{
        conditions: [
          { type: "amount", op: "under", cents: 80000 },
          { type: "shop", shop: "groceries" },
        ],
      }],
    },
  ],
};

describe("sentence parts", () => {
  it("spells out the schema renderer's sentence, part by part", () => {
    const documents = [example.default!, ...example.customs!];
    for (const document of documents) {
      const parts = sentenceParts(document);
      expect(parts.map((part) => part.text).join("")).toBe(renderSentence(document));
    }
  });

  it("colours the keywords: money, comparison, shop and minutes", () => {
    const kinds = sentenceParts(example.customs![0]!).map((part) => part.kind);
    expect(kinds).toContain("money");
    expect(kinds).toContain("comparison");
    expect(kinds).toContain("shop");
    expect(kinds).toContain("minutes");
  });
});