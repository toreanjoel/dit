// @vitest-environment jsdom
// Task 13 tests: a new document can be written and saved with the keyboard
// alone — every field is a native control in the tab order, the sentence
// renders live, and saving sends the whole library to PUT /admin/library.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Library } from "@dit/schema";
import { mountEditor } from "../src/editor-ui.js";
import { idFromName, sentenceOf } from "../src/editor.js";

/** Every element a keyboard can focus, in tab order. */
function focusables(root: HTMLElement): HTMLElement[] {
  const selector = "input, select, button, textarea, [tabindex]";
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute("disabled"),
  );
}

/** Type into a field the way a keyboard does: set the value, fire input. */
function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Pick a dropdown option the way a keyboard does. */
function pick(field: HTMLSelectElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("sentence editor", () => {
  let container: HTMLElement;
  let saved: unknown[];

  beforeEach(() => {
    document.body.innerHTML = "<section id='editor'></section>";
    container = document.querySelector<HTMLElement>("#editor")!;
    saved = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "PUT") saved.push(JSON.parse(init.body as string));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Mount the editor with an empty library and a save that always works. */
  function mount() {
    const update = mountEditor(container, {
      library: () => null,
      save: async (library) => {
        await fetch("/admin/library", { method: "PUT", body: JSON.stringify(library) });
        return undefined;
      },
    });
    return update;
  }

  it("is keyboard-only: every field is focusable, in order, and Enter saves", () => {
    mount();
    const fields = focusables(container);
    // Name, code, minutes, clause op, clause amount, clause shop, remove,
    // add clause, save.
    expect(fields.length).toBeGreaterThanOrEqual(9);
    expect(fields[0]!.id).toBe("doc-name");
    // A valid form submits with Enter (requestSubmit runs validation and the
    // submit event, exactly what pressing Enter in a field does); an empty
    // required field blocks it.
    const form = container.querySelector<HTMLFormElement>("#editor-form")!;
    form.requestSubmit();
    expect(saved.length).toBe(0);
    type(container.querySelector<HTMLInputElement>("#doc-name")!, "Test");
    type(container.querySelector<HTMLInputElement>(".cents")!, "100");
    form.requestSubmit();
    expect(saved.length).toBe(1);
  });

  it("writes a new document with the keyboard and saves it", () => {
    mount();
    type(container.querySelector<HTMLInputElement>("#doc-name")!, "Fuel run");
    type(container.querySelector<HTMLInputElement>("#doc-code")!, "-.");
    type(container.querySelector<HTMLInputElement>("#doc-minutes")!, "20");
    const [clause] = container.querySelectorAll<HTMLElement>(".clause");
    type(clause!.querySelector<HTMLInputElement>(".cents")!, "500");
    pick(clause!.querySelector<HTMLSelectElement>(".shop")!, "fuel");

    const preview = container.querySelector<HTMLElement>("#preview")!;
    expect(preview.textContent).toBe(
      "Allow purchases under R500 and only at fuel stations for the next 20 minutes.",
    );

    container.querySelector<HTMLFormElement>("#editor-form")!.requestSubmit();
    expect(saved.length).toBe(1);
    const library = Library.parse(saved[0]);
    expect(library.customs).toHaveLength(1);
    expect(library.customs[0]!.name).toBe("Fuel run");
    expect(library.customs[0]!.id).toBe("fuel-run");
  });

  it("refuses an invalid document with a clear message and saves nothing", () => {
    mount();
    type(container.querySelector<HTMLInputElement>("#doc-name")!, "Bad code");
    type(container.querySelector<HTMLInputElement>("#doc-code")!, "toolong");
    container.querySelector<HTMLFormElement>("#editor-form")!.requestSubmit();
    const error = container.querySelector<HTMLElement>("#editor-error")!;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toMatch(/code/i);
    expect(saved).toHaveLength(0);
  });

  it("renders the id and sentence helpers", () => {
    expect(idFromName("Fuel  Run!")).toBe("fuel-run");
    expect(
      sentenceOf({
        name: "Groceries", code: ".-", minutes: 30,
        clauses: [{ amountCents: 80000, amountOp: "under", shop: "groceries" }],
      }),
    ).toBe("Allow purchases under R800 and only at grocery stores for the next 30 minutes.");
  });
});