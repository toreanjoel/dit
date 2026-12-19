// Task 14 tests: editing a saved document. The editor opens a document with
// its id and kind kept, so saving replaces it instead of adding another
// (SPEC section 8: the documents page is where documents are created or
// edited).
import { describe, expect, it } from "vitest";
import type { Library } from "@dit/schema";
import {
  canAdd,
  documentToDraft,
  draftIntoLibrary,
  draftToDocument,
  newDraft,
} from "../src/editor.js";

/** A small saved library, as the server would hold it. */
const LIBRARY: Library = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 80000 }] }],
  },
  customs: [
    {
      id: "groceries",
      kind: "custom",
      name: "Groceries",
      code: ".-",
      minutes: 30,
      clauses: [
        { conditions: [{ type: "amount", op: "under", cents: 60000 }, { type: "shop", shop: "groceries" }] },
      ],
    },
  ],
};

describe("editing a saved document", () => {
  it("opens a custom document and gives it back unchanged", () => {
    const doc = LIBRARY.customs[0]!;
    const built = draftToDocument(documentToDraft(doc));
    expect(built.ok).toBe(true);
    expect(built.ok && built.document).toEqual(doc);
  });

  it("keeps the id when the name changes", () => {
    const draft = documentToDraft(LIBRARY.customs[0]!);
    draft.name = "Food run";
    const built = draftToDocument(draft);
    expect(built.ok && built.document.id).toBe("groceries");
  });

  it("replaces the edited document instead of adding another", () => {
    const draft = documentToDraft(LIBRARY.customs[0]!);
    draft.clauses[0]!.amount.cents = 70000;
    const built = draftIntoLibrary(draft, LIBRARY);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.library.customs).toHaveLength(1);
    expect(built.library.customs[0]!.id).toBe("groceries");
    expect(built.library.customs[0]!.clauses[0]!.conditions[0]).toMatchObject({ cents: 70000 });
  });

  it("edits the default in place and offers no duration", () => {
    const draft = documentToDraft(LIBRARY.default!);
    expect(canAdd(draft).for).toBe(false);
    const same = draftIntoLibrary(draft, LIBRARY);
    expect(same.ok && same.library.default).toEqual(LIBRARY.default);
    draft.clauses[0]!.amount.cents = 90000;
    const changed = draftIntoLibrary(draft, LIBRARY);
    expect(changed.ok && changed.library.default?.clauses[0]?.conditions[0]).toMatchObject({ cents: 90000 });
  });

  it("still adds a new document when none is being edited", () => {
    const draft = newDraft();
    draft.name = "Errands";
    draft.clauses[0]!.amount.cents = 20000;
    const built = draftIntoLibrary(draft, LIBRARY);
    expect(built.ok && built.library.customs).toHaveLength(2);
  });
});