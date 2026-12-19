// @vitest-environment jsdom
// Task 14 tests: the sentence editor writes the document as text — tokens in
// the sentence, hint words to grow it — and saves through the library. The
// keyboard-only rule still holds: every token is a real button.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Library } from "@dit/schema";
import { mountSentenceEditor } from "../src/sentence-editor.js";
import { newDraft, sentenceOf } from "../src/editor.js";

/** Every element a keyboard can focus, in tab order. */
function focusables(root: HTMLElement): HTMLElement[] {
  const selector = "input, select, button, textarea, [tabindex]";
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => !element.hasAttribute("disabled"),
  );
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

  /** Click one of the hint words. */
  function clickHint(word: string): void {
    const hint = Array.from(container.querySelectorAll<HTMLButtonElement>(".hint")).find(
      (button) => button.textContent === word,
    )!;
    hint.click();
  }

  /** Mount the editor with an empty library and a save that always works. */
  function mount() {
    return mountSentenceEditor(container, {
      library: () => null,
      save: async (library) => {
        await fetch("/admin/library", { method: "PUT", body: JSON.stringify(library) });
        return undefined;
      },
    });
  }

  it("starts as the shortest sentence, with the amount selected", () => {
    mount();
    const line = container.querySelector<HTMLElement>("#sentence-line")!;
    expect(line.textContent).toBe("Allow purchases under R___.");
    // The amount token is there, the hint words are offered, and a plus
    // opens them as a list to pick from.
    expect(line.querySelector(".token-money")!.textContent).toBe("R___");
    const hints = Array.from(container.querySelectorAll<HTMLElement>(".hint")).map((h) => h.textContent);
    expect(hints).toEqual(["and", "or", "for", "+"]);
  });

  it("grows the sentence with the hint words and saves it", () => {
    const editor = mount();
    container.querySelector<HTMLInputElement>("#doc-name")!.value = "Fuel run";
    container.querySelector<HTMLInputElement>("#doc-code")!.value = "-.";

    // Click the money token, type the amount, press Enter.
    container.querySelector<HTMLButtonElement>(".token-money")!.click();
    const input = container.querySelector<HTMLInputElement>(".token-input")!;
    input.value = "500";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(container.querySelector<HTMLElement>("#preview")!.textContent).toBe(
      "Allow purchases under R500.",
    );

    // "and" adds the shop token; pick fuel stations from the list.
    clickHint("and");
    container.querySelector<HTMLButtonElement>(".token-shop")!.click();
    const fuel = Array.from(container.querySelectorAll<HTMLButtonElement>(".shop-list button")).find(
      (button) => button.textContent === "fuel stations",
    )!;
    fuel.click();

    // "for" adds the minutes token; type 20.
    clickHint("for");
    container.querySelector<HTMLButtonElement>(".token-minutes")!.click();
    const minutes = container.querySelector<HTMLInputElement>(".token-input")!;
    minutes.value = "20";
    minutes.dispatchEvent(new Event("change", { bubbles: true }));

    expect(container.querySelector<HTMLElement>("#preview")!.textContent).toBe(
      "Allow purchases under R500 and only at fuel stations for the next 20 minutes.",
    );
    expect(editor.draft.name).toBe("Fuel run");

    container.querySelector<HTMLButtonElement>("#save-document")!.click();
    expect(saved.length).toBe(1);
    const library = Library.parse(saved[0]);
    expect(library.customs).toHaveLength(1);
    expect(library.customs[0]!.name).toBe("Fuel run");
    expect(library.customs[0]!.minutes).toBe(20);
  });

  it("switches the comparison and removes a part with backspace", () => {
    mount();
    const comparison = container.querySelector<HTMLButtonElement>(".token-comparison")!;
    comparison.click();
    expect(container.querySelector(".token-comparison")!.textContent).toBe("up to");

    // Backspace on the amount token removes it (SPEC section 8).
    const money = container.querySelector<HTMLButtonElement>(".token-money")!;
    money.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
    expect(container.querySelector<HTMLElement>("#sentence-line")!.textContent).toBe("Allow purchases .");
  });

  it("removes an added part with its X", () => {
    mount();
    clickHint("for");
    expect(container.querySelector(".token-minutes")).not.toBeNull();
    container.querySelector<HTMLButtonElement>(".part-remove")!.click();
    expect(container.querySelector(".token-minutes")).toBeNull();
    expect(container.querySelector<HTMLElement>("#sentence-line")!.textContent).toBe("Allow purchases under R___.");
  });

  it("refuses an unfinished sentence with a clear message", () => {
    mount();
    container.querySelector<HTMLInputElement>("#doc-name")!.value = "No amount";
    container.querySelector<HTMLButtonElement>("#save-document")!.click();
    const error = container.querySelector<HTMLElement>("#editor-error")!;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toMatch(/amount/i);
    expect(saved).toHaveLength(0);
  });

  it("is keyboard-only: every token is a focusable button", () => {
    mount();
    const fields = focusables(container);
    expect(fields.length).toBeGreaterThanOrEqual(8);
    for (const field of fields) {
      expect(field.tagName === "BUTTON" || field.tagName === "INPUT").toBe(true);
    }
  });

  it("renders the draft helpers", () => {
    const draft = newDraft();
    expect(sentenceOf(draft)).toBe("Allow purchases under R___.");
    draft.clauses[0]!.amount.cents = 80000;
    draft.clauses[0]!.shop = { present: true, shop: "groceries" };
    expect(sentenceOf(draft)).toBe("Allow purchases under R800 and only at grocery stores.");
  });
});

