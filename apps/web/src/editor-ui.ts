import { ShopType, SHOP_TYPES, type Library as LibraryType } from "@dit/schema";
import { draftIntoLibrary, emptyClause, sentenceOf, type ClauseDraft, type Draft } from "./editor.js";

/**
 * The sentence editor's form (task 13). Every field is a native control, so
 * the whole document can be written and saved with the keyboard alone: Tab
 * moves through the fields, Enter submits the form.
 */

/** The shop types in the order the schema lists them. */
const SHOP_ORDER = ShopType.options;

/** What the form needs from the page around it. */
export interface EditorOptions {
  /** The library as it is on the server, or `null` when nothing is saved. */
  library: () => LibraryType | null;
  /** Save the library; resolve with an error message, or `undefined` on success. */
  save: (library: unknown) => Promise<string | undefined>;
}

/** One clause row's controls. */
interface ClauseControls {
  row: HTMLElement;
  op: HTMLSelectElement;
  cents: HTMLInputElement;
  shop: HTMLSelectElement;
}

/** Build one clause row and append it to the clauses container. */
function addClauseRow(clauses: HTMLElement, onChange: () => void): ClauseControls {
  const row = document.createElement("div");
  row.className = "clause";

  const amountLabel = document.createElement("label");
  amountLabel.append("Amount ");
  const op = document.createElement("select");
  op.className = "op";
  for (const value of ["under", "up_to"] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value === "under" ? "under" : "up to";
    op.append(option);
  }
  op.addEventListener("change", onChange);
  const cents = document.createElement("input");
  cents.type = "number";
  cents.min = "1";
  cents.step = "1";
  cents.className = "cents";
  cents.placeholder = "R";
  cents.addEventListener("input", onChange);
  amountLabel.append(op, cents);

  const shopLabel = document.createElement("label");
  shopLabel.append("Shop ");
  const shop = document.createElement("select");
  shop.className = "shop";
  const anywhere = document.createElement("option");
  anywhere.value = "";
  anywhere.textContent = "anywhere";
  shop.append(anywhere);
  for (const value of SHOP_ORDER) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = SHOP_TYPES[value].words;
    shop.append(option);
  }
  shop.addEventListener("change", onChange);
  shopLabel.append(shop);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => {
    row.remove();
    onChange();
  });

  row.append(amountLabel, shopLabel, remove);
  clauses.append(row);
  return { row, op, cents, shop };
}

/** Read the form into a draft. */
function readDraft(controls: ClauseControls[], name: HTMLInputElement, code: HTMLInputElement, minutes: HTMLInputElement): Draft {
  const clauses: ClauseDraft[] = controls.map(({ op, cents, shop }) => ({
    amountCents: cents.value === "" ? undefined : Math.round(Number(cents.value) * 100),
    amountOp: op.value === "up_to" ? "up_to" : "under",
    shop: shop.value === "" ? undefined : (shop.value as ShopType),
  }));
  return {
    name: name.value,
    code: code.value,
    minutes: minutes.value === "" ? undefined : Number(minutes.value),
    clauses: clauses.length > 0 ? clauses : [emptyClause()],
  };
}

/**
 * Mount the editor form into a container and wire it up.
 *
 * @param container - the section the form goes into; it must be empty.
 * @param options - how to read the saved library and how to save.
 * @returns a function that re-reads the library (call after a save or load).
 */
export function mountEditor(container: HTMLElement, options: EditorOptions): () => void {
  container.textContent = "";
  const form = document.createElement("form");
  form.className = "editor-form";
  form.id = "editor-form";

  const nameLabel = document.createElement("label");
  nameLabel.htmlFor = "doc-name";
  nameLabel.textContent = "Name";
  const name = document.createElement("input");
  name.id = "doc-name";
  name.required = true;
  name.maxLength = 24;

  const codeLabel = document.createElement("label");
  codeLabel.htmlFor = "doc-code";
  codeLabel.textContent = "Morse code";
  const code = document.createElement("input");
  code.id = "doc-code";
  code.pattern = "[.-]{1,5}";
  code.placeholder = ".-";

  const minutesLabel = document.createElement("label");
  minutesLabel.htmlFor = "doc-minutes";
  minutesLabel.textContent = "for the next (minutes)";
  const minutes = document.createElement("input");
  minutes.id = "doc-minutes";
  minutes.type = "number";
  minutes.min = "1";
  minutes.max = "240";

  const clauses = document.createElement("div");
  clauses.id = "clauses";
  const controls: ClauseControls[] = [];
  const addClause = (): ClauseControls => {
    const row = addClauseRow(clauses, update);
    controls.push(row);
    return row;
  };
  addClause();

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.id = "add-clause";
  addButton.textContent = "Add clause (or)";
  addButton.addEventListener("click", () => {
    addClause();
    update();
  });

  const preview = document.createElement("p");
  preview.id = "preview";
  preview.className = "preview";
  preview.setAttribute("aria-live", "polite");

  const error = document.createElement("p");
  error.id = "editor-error";
  error.className = "login-error";
  error.setAttribute("role", "alert");
  error.hidden = true;

  const saveButton = document.createElement("button");
  saveButton.type = "submit";
  saveButton.textContent = "Save document";

  form.append(
    nameLabel, name, codeLabel, code, minutesLabel, minutes,
    clauses, addButton, preview, error, saveButton,
  );
  container.append(form);

  /** Redraw the live sentence under the form. */
  function update(): void {
    const draft = readDraft(controls, name, code, minutes);
    preview.textContent = sentenceOf(draft) || "…";
  }
  for (const field of [name, code, minutes]) {
    field.addEventListener("input", update);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    error.hidden = true;
    const draft = readDraft(controls, name, code, minutes);
    const built = draftIntoLibrary(draft, options.library());
    if (!built.ok) {
      error.textContent = built.message;
      error.hidden = false;
      return;
    }
    void options.save(built.library).then((message) => {
      if (message === undefined) {
        form.reset();
        controls.length = 0;
        clauses.textContent = "";
        addClause();
        update();
      } else {
        error.textContent = message;
        error.hidden = false;
      }
    });
  });

  update();
  return update;
}