import { SHOP_TYPES, ShopType, type Document, type Library as LibraryType } from "@dit/schema";
import {
  canAdd,
  documentToDraft,
  draftIntoLibrary,
  idFromName,
  newDraft,
  sentenceOf,
  type ClauseDraft,
  type Draft,
} from "./editor.js";

/**
 * The sentence editor (SPEC section 8): the sentence itself is the form. It
 * reads as one line of text with tokens in it — money, comparison, shop type,
 * minutes — each a real button that edits its value in place. The sentence
 * grows only when the owner adds a word ("and", "or", "for"), and a backspace
 * on an added part removes it.
 */

/** Where a draft would be previewed: the default, or one custom document. */
export type PreviewTarget = { kind: "default" } | { kind: "custom"; id: string };

/** What the editor needs from the page around it. */
export interface EditorOptions {
  /** The library as it is on the server, or `null` when nothing is saved. */
  library: () => LibraryType | null;
  /** Save the library; resolve with an error message, or `undefined` on success. */
  save: (library: LibraryType) => Promise<string | undefined>;
  /**
   * Called after every change: the library the draft would make (with the
   * draft document added or replaced), or `null` while the draft is
   * incomplete, and the document it previews.
   */
  changed?: (library: LibraryType | null, target: PreviewTarget | null) => void;
  /** Called after a save, with the saved document's id and name. */
  saved?: (id: string, name: string) => void;
}

/** The live editor, so tests and the page can drive it. */
export interface SentenceEditor {
  /** The draft behind the sentence. */
  draft: Draft;
  /** Redraw the sentence from the draft. */
  render: () => void;
  /** The sentence line, for tests. */
  line: HTMLElement;
  /** Open a saved document for editing; the draft keeps its id and kind. */
  load: (document: Document) => void;
}

/** One token's kind, for the class name and the screen reader. */
type TokenKind = "money" | "comparison" | "shop" | "minutes";

/**
 * Build a token button.
 *
 * @param kind - the token kind, for the class name and the colour.
 * @param label - the text on the token.
 * @param aria - the screen reader label.
 * @param activate - what a click does: edit the value, or open the list.
 * @param remove - what a backspace does: the part leaves the sentence
 *   (SPEC section 8). Defaults to the click.
 */
function token(
  kind: TokenKind,
  label: string,
  aria: string,
  activate: () => void,
  remove?: () => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `token token-${kind}`;
  button.textContent = label;
  button.setAttribute("aria-label", aria);
  button.addEventListener("click", activate);
  // Backspace on an added part removes it (SPEC section 8).
  button.addEventListener("keydown", (event) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (remove !== undefined) remove();
      else activate();
    }
  });
  return button;
}

/**
 * Wrap an added part of the sentence so it carries a small X at its top
 * right that removes it (SPEC section 8: an added part can be taken away).
 *
 * @param nodes - the words and tokens of the part.
 * @param remove - what the X does.
 * @returns the wrapped part.
 */
function removable(nodes: Node[], remove: () => void): HTMLSpanElement {
  const part = document.createElement("span");
  part.className = "part";
  part.append(...nodes);
  const x = document.createElement("button");
  x.type = "button";
  x.className = "part-remove";
  x.setAttribute("aria-label", "Remove this part");
  x.title = "Remove this part";
  x.addEventListener("click", remove);
  part.append(x);
  return part;
}

/** Plain text in the sentence. */
function text(value: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "plain";
  span.textContent = value;
  return span;
}

/**
 * Mount the sentence editor into a container.
 *
 * @param container - the section the editor goes into; it must be empty.
 * @param options - how to read the saved library, how to save, and a hook for
 *   every change (the preview).
 * @returns the live editor, with its draft and a redraw function.
 */
export function mountSentenceEditor(container: HTMLElement, options: EditorOptions): SentenceEditor {
  container.textContent = "";
  const editor: SentenceEditor = {
    draft: newDraft(),
    render: () => undefined,
    line: container,
    load: () => undefined,
  };

  const nameRow = document.createElement("div");
  nameRow.className = "name-row";
  const nameInput = document.createElement("input");
  nameInput.id = "doc-name";
  nameInput.placeholder = "Name";
  nameInput.className = "doc-name";
  nameInput.maxLength = 24;
  nameInput.setAttribute("aria-label", "Document name");
  const codeInput = document.createElement("input");
  codeInput.id = "doc-code";
  codeInput.placeholder = "Morse code";
  codeInput.maxLength = 5;
  codeInput.className = "doc-code morse";
  codeInput.setAttribute("aria-label", "Morse code");
  nameRow.append(nameInput);

  const line = document.createElement("p");
  line.className = "doc-sentence sentence-line";
  line.id = "sentence-line";

  const hints = document.createElement("div");
  hints.className = "hints";
  const typed = document.createElement("input");
  typed.id = "typed-word";
  typed.placeholder = "";
  typed.setAttribute("aria-label", "Type a word to add a part of the sentence");
  typed.autocomplete = "off";
  // Kept for typing the words by keyboard, but not drawn: the pills do it.
  typed.className = "visually-hidden";
  hints.append(typed);

  const preview = document.createElement("p");
  // The plain sentence, read out to screen readers; the coloured line above
  // already shows it, so it is not drawn twice.
  preview.className = "preview visually-hidden";
  preview.id = "preview";
  preview.setAttribute("aria-live", "polite");

  const error = document.createElement("p");
  error.id = "editor-error";
  error.className = "login-error";
  error.setAttribute("role", "alert");
  error.hidden = true;

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.id = "save-document";
  saveButton.textContent = "Save document";

  nameRow.append(nameInput, codeInput, line, hints);
  container.className = "doc-page editor-sheet";
  container.append(nameRow, preview, error, saveButton);

  /** Read the two small fields into the draft. */
  function syncFields(): void {
    editor.draft.name = nameInput.value;
    editor.draft.code = codeInput.value;
  }

  /** Notify the preview hook that the draft changed. */
  function notify(): void {
    syncFields();
    const built = draftIntoLibrary(editor.draft, options.library());
    options.changed?.(
      built.ok ? built.library : null,
      built.ok
        ? editor.draft.kind === "default"
          ? { kind: "default" }
          : { kind: "custom", id: editor.draft.id ?? idFromName(editor.draft.name) }
        : null,
    );
    editor.render();
  }

  /** Edit a money or minutes value in place: the token becomes a small
   *  number field right where it sat in the sentence. */
  function editNumber(
    anchor: HTMLElement,
    current: number | undefined,
    prefix: string,
    commit: (value: number | undefined) => void,
  ): void {
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.step = "1";
    input.className = `token-input token-input-${prefix === "minutes" ? "minutes" : "money"}`;
    input.value = current === undefined ? "" : String(Math.round(current / 100));
    input.setAttribute("aria-label", prefix);
    const accept = (): void => {
      commit(input.value === "" ? undefined : Math.round(Number(input.value) * 100));
    };
    input.addEventListener("change", accept);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        accept();
      }
      if (event.key === "Escape") editor.render();
    });
    input.addEventListener("blur", accept);
    anchor.replaceWith(input);
    input.focus();
  }

  /** Show the words that can be added as a list to pick from, under the
   *  hints, so adding a part never depends on knowing the hint words. */
  function pickWord(words: readonly ("and" | "or" | "for")[]): void {
    const list = document.createElement("div");
    list.className = "shop-list";
    for (const word of words) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "hint";
      option.textContent = word;
      option.setAttribute("aria-label", `Add: ${word}`);
      option.addEventListener("click", () => {
        list.remove();
        addWord(word);
      });
      list.append(option);
    }
    hints.after(list);
    list.querySelector<HTMLButtonElement>("button")?.focus();
  }

  /** Pick a shop type from the short list under the word (SPEC section 8). */
  function pickShop(clause: ClauseDraft): void {
    const list = document.createElement("div");
    list.className = "shop-list";
    for (const value of ShopType.options) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "token token-shop";
      option.textContent = SHOP_TYPES[value].words;
      option.addEventListener("click", () => {
        clause.shop.shop = value;
        notify();
      });
      list.append(option);
    }
    line.after(list);
    list.querySelector<HTMLButtonElement>("button")?.focus();
  }

  /** Draw one clause into the sentence line. */
  function drawClause(clause: ClauseDraft, index: number, many: boolean): void {
    // A clause after the first is an added "or" part: it is drawn into its
    // own wrapper with an X, then put into the line.
    const target: HTMLElement = index > 0 ? document.createElement("span") : line;
    if (index > 0) {
      line.append(text(", "));
      const or = document.createElement("span");
      or.className = "hint-word";
      or.textContent = "or ";
      target.append(or);
    }
    if (clause.amount.present) {
      const op = token(
        "comparison",
        clause.amount.op === "under" ? "under" : "up to",
        "Comparison: click to switch between under and up to",
        () => {
          clause.amount.op = clause.amount.op === "under" ? "up_to" : "under";
          notify();
        },
      );
      const money = token(
        "money",
        clause.amount.cents === undefined ? "R___" : `R${clause.amount.cents / 100}`,
        "Amount: click to type a number, backspace to remove",
        () =>
          editNumber(money, clause.amount.cents, "amount", (cents) => {
            clause.amount.cents = cents;
            notify();
          }),
        () => {
          clause.amount = { present: false, op: "under", cents: undefined };
          notify();
        },
      );
      if (clause.amount.cents === undefined) money.classList.add("token-empty");
      target.append(op, text(" "), money);
    }
    if (clause.shop.present) {
      const and = document.createElement("span");
      and.className = "hint-word";
      and.textContent = " and ";
      const words = clause.shop.shop === undefined ? "___" : SHOP_TYPES[clause.shop.shop].words;
      const shopToken = token(
        "shop",
        words,
        "Shop type: click to pick from the list, backspace to remove",
        () => {
          if (clause.shop.shop === undefined) {
            pickShop(clause);
          } else {
            clause.shop.shop = undefined;
            notify();
          }
        },
        () => {
          clause.shop = { present: false, shop: undefined };
          notify();
        },
      );
      if (clause.shop.shop === undefined) shopToken.classList.add("token-empty");
      target.append(
        and,
        removable([text("only at "), shopToken], () => {
          clause.shop = { present: false, shop: undefined };
          notify();
        }),
      );
    }
    if (index > 0) {
      line.append(
        removable(Array.from(target.childNodes), () => {
          editor.draft.clauses.splice(index, 1);
          notify();
        }),
      );
    }
    if (!clause.amount.present && !clause.shop.present && many) {
      // An empty clause is only shown while the owner is mid-way through
      // removing parts; it reads as nothing.
    }
  }

  /** Redraw the whole sentence from the draft. */
  editor.render = (): void => {
    syncFields();
    line.textContent = "";
    line.append(text("Allow purchases "));
    editor.draft.clauses.forEach((clause, index) => drawClause(clause, index, editor.draft.clauses.length > 1));
    if (editor.draft.minutes.present) {
      const minutes = editor.draft.minutes.minutes;
      const minutesToken = token(
        "minutes",
        minutes === undefined ? "___" : String(minutes),
        "Minutes: click to type a number, backspace to remove",
        () =>
          editNumber(
            minutesToken,
            minutes === undefined ? undefined : minutes * 100,
            "minutes",
            (cents) => {
              editor.draft.minutes.minutes = cents === undefined ? undefined : cents / 100;
              notify();
            },
          ),
        () => {
          editor.draft.minutes = { present: false, minutes: undefined };
          notify();
        },
      );
      if (minutes === undefined) minutesToken.classList.add("token-empty");
      const forWord = document.createElement("span");
      forWord.className = "hint-word";
      forWord.textContent = " for ";
      line.append(
        forWord,
        removable([text("the next "), minutesToken, text(" minutes")], () => {
          editor.draft.minutes = { present: false, minutes: undefined };
          notify();
        }),
      );
    }
    line.append(text("."));

    // The hint words: faint buttons, offered only when they can be added.
    hints.textContent = "";
    hints.append(typed);
    const allowed = canAdd(editor.draft);
    for (const word of ["and", "or", "for"] as const) {
      if (!allowed[word]) continue;
      const hint = document.createElement("button");
      hint.type = "button";
      hint.className = `hint hint-${word}`;
      hint.textContent = word;
      hint.setAttribute("aria-label", `Add: ${word}`);
      hint.addEventListener("click", () => addWord(word));
      typed.before(hint);
    }
    // A plus that opens the same words as a list to pick from, so adding a
    // part never depends on knowing the hint words.
    const available = (["and", "or", "for"] as const).filter((word) => allowed[word]);
    if (available.length > 0) {
      const plus = document.createElement("button");
      plus.type = "button";
      plus.className = "hint hint-plus";
      plus.textContent = "+";
      plus.setAttribute("aria-label", "Add a part of the sentence");
      plus.addEventListener("click", () => pickWord(available));
      typed.before(plus);
    }

    preview.textContent = sentenceOf(editor.draft);
  };

  /** Add a part of the sentence: "and", "or" or "for" (SPEC section 8). */
  function addWord(word: "and" | "or" | "for"): void {
    const last = editor.draft.clauses[editor.draft.clauses.length - 1];
    if (word === "and" && last) {
      last.shop.present = true;
    } else if (word === "or") {
      editor.draft.clauses.push({
        amount: { present: true, op: "under", cents: undefined },
        shop: { present: false, shop: undefined },
      });
    } else if (word === "for") {
      editor.draft.minutes.present = true;
    }
    notify();
  }

  /** Remove the last added part, the way a backspace does. */
  function removeLastPart(): void {
    if (editor.draft.minutes.present) {
      editor.draft.minutes = { present: false, minutes: undefined };
    } else {
      const last = editor.draft.clauses[editor.draft.clauses.length - 1];
      if (last === undefined) return;
      if (last.shop.present) last.shop = { present: false, shop: undefined };
      else if (last.amount.present && editor.draft.clauses.length > 1) editor.draft.clauses.pop();
      else if (last.amount.present) last.amount = { present: false, op: "under", cents: undefined };
    }
    notify();
  }

  for (const field of [nameInput, codeInput]) {
    field.addEventListener("input", notify);
  }
  typed.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const word = typed.value.trim().toLowerCase();
      if (word === "and" || word === "or" || word === "for") {
        if (canAdd(editor.draft)[word]) addWord(word);
      } else if (word === "") {
        removeLastPart();
      }
      typed.value = "";
    }
  });
  saveButton.addEventListener("click", () => {
    error.hidden = true;
    syncFields();
    const built = draftIntoLibrary(editor.draft, options.library());
    if (!built.ok) {
      error.textContent = built.message;
      error.hidden = false;
      return;
    }
    // A new document has no id yet: the id is the name turned into one.
    const savedId = editor.draft.id ?? idFromName(editor.draft.name);
    const savedName = editor.draft.name;
    void options.save(built.library).then((message) => {
      if (message === undefined) {
        options.saved?.(savedId, savedName);
        editor.draft = newDraft();
        nameInput.value = "";
        codeInput.value = "";
        notify();
      } else {
        error.textContent = message;
        error.hidden = false;
      }
    });
  });

  /** Open a saved document for editing: the draft keeps its id and kind, so
   *  saving replaces the saved document instead of adding another. */
  editor.load = (document: Document): void => {
    editor.draft = documentToDraft(document);
    nameInput.value = editor.draft.name;
    codeInput.value = editor.draft.code;
    notify();
  };

  editor.render();
  return editor;
}