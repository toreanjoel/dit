// Task 12 tests: the section 5 example library renders on the documents page,
// and an empty database shows the "nothing saved yet" status.
import { describe, expect, it } from "vitest";
import type { Library as LibraryType } from "@dit/schema";
import { toPage } from "../src/documents.js";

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

describe("documents page", () => {
  it("renders the section 5 example library", () => {
    const { status, rows } = toPage({
      revision: 7,
      savedAt: "2026-12-19T00:00:00.000Z",
      library: exampleLibrary,
    });
    expect(status.hasLibrary).toBe(true);
    expect(rows.map((row) => row.sentence)).toEqual([
      "Allow purchases under R300.",
      "Allow purchases under R800 and only at grocery stores for the next 30 minutes.",
      "Allow purchases under R800 and only at grocery stores, or under R400 and only at pharmacies for the next 60 minutes.",
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Default", "Groceries", "Errands"]);
  });

  it("shows the nothing-saved status when the library is empty", () => {
    const { status, rows } = toPage({ revision: 0, savedAt: null, library: null });
    expect(status.hasLibrary).toBe(false);
    expect(status.text).toBe("Nothing saved yet.");
    expect(rows).toEqual([]);
  });

  it("refuses a library that is not valid", () => {
    expect(() =>
      toPage({ revision: 1, savedAt: null, library: { version: 1, revision: 1 } }),
    ).toThrow();
  });
});