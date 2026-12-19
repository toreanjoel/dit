import tokens from "../../../design/tokens.json";
import wordmarkPaperUrl from "../../../design/Brand/Wordmark-on-Paper.svg";
import wordmarkNightUrl from "../../../design/Brand/Wordmark-on-Night.svg";
import type { Document, Library as LibraryType } from "@dit/schema";
import { toPage, type LibraryResponse } from "./documents.js";
import { mountSentenceEditor, type PreviewTarget } from "./sentence-editor.js";
import {
  amountFromInput,
  sampleLine,
  setupLibrary,
  starterClauses,
  type SampleResult,
  type Starter,
} from "./setup.js";
import "./styles.css";

/**
 * The documents page (SPEC section 8): a full-screen deck of pages. Each
 * saved document is one page, centred both ways, and the last page is the
 * sentence editor. Scroll or use the arrows to move between pages, left and
 * right; every button on the page shares one look.
 */

/** The theme the page shows: the paper (light) or the night (dark) one. */
type Theme = "paper" | "night";

/** Small line icons for the icon buttons, drawn in the text colour. */
const icon = (path: string): string =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
/** The sun: switch to the paper theme. */
const SUN_ICON = icon('<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>');
/** The moon: switch to the night theme. */
const MOON_ICON = icon('<path d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z"/>');
/** Edit a document. */
const EDIT_ICON = icon('<path d="M10.5 2.5l3 3L6 13H3v-3z"/>');
/** Upload to the card. */
const UPLOAD_ICON = icon('<path d="M8 11V2.5M4.5 6L8 2.5 11.5 6M2.5 13.5h11"/>');
/** Put the card back to allowing everything. */
const OPEN_ICON = icon('<path d="M8 2v7M5.5 6.5L8 9l2.5-2.5M3 11.5h10M3 13.5h10"/>');
/** Delete a document. */
const DELETE_ICON = icon('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>');

/**
 * Show that an upload is under way and how it ended: the button spins and
 * is disabled, a small notice at the top says what is happening, then turns
 * green on success or red on a problem, using the status line's words.
 *
 * @param button - the icon button that started it.
 * @param busyText - what the notice says while it runs.
 * @param run - the upload; it writes its outcome to the status line.
 * @returns a promise that settles when the upload has ended.
 */
async function withProgress(button: HTMLButtonElement, busyText: string, run: () => Promise<void>): Promise<void> {
  const notice = document.querySelector<HTMLElement>("#upload-notice")!;
  const status = document.querySelector<HTMLElement>("#status")!;
  window.clearTimeout(Number(notice.dataset.timer ?? 0));
  notice.className = "upload-notice busy";
  notice.textContent = busyText;
  notice.hidden = false;
  button.classList.add("busy");
  button.disabled = true;
  try {
    await run();
  } catch {
    status.textContent = "The server could not be reached.";
  } finally {
    button.classList.remove("busy");
    button.disabled = false;
  }
  const text = status.textContent ?? "";
  const ok = text === "Uploaded to the card.";
  notice.className = `upload-notice ${ok ? "ok" : "failed"}`;
  notice.textContent = ok ? `✓ ${text}` : `✕ ${text}`;
  notice.dataset.timer = String(window.setTimeout(() => (notice.hidden = true), ok ? 3500 : 7000));
}

/** Where the chosen theme is remembered between visits. */
const THEME_KEY = "dit-theme";

/**
 * Apply the design tokens (design/tokens.json) as CSS custom properties,
 * for the paper or the night palette (SPEC section 8: the two themes).
 *
 * @param theme - the theme to apply.
 */
function applyTokens(theme: Theme): void {
  const colours = tokens.colour[theme];
  const root = document.documentElement.style;
  root.setProperty("--paper", colours.paper);
  root.setProperty("--ink", colours.ink);
  root.setProperty("--muted", colours.muted);
  root.setProperty("--secondary", colours.secondary);
  root.setProperty("--hairline", colours.hairline);
  root.setProperty("--code-surface", colours["code-surface"]);
  root.setProperty("--money", colours.money);
  root.setProperty("--category", colours.category);
  root.setProperty("--time", colours.time);
  root.setProperty("--morse", colours.morse);
  root.setProperty("--country", colours.country);
  root.setProperty("--channel", colours.channel);
  root.setProperty("--decline", colours.decline);
  root.setProperty("--font-title", `"${tokens.type.title.family}", serif`);
  root.setProperty("--font-prose", `"${tokens.type.prose.family}", serif`);
  root.setProperty("--font-mono", `"${tokens.type.code.family}", monospace`);
  document.querySelector<HTMLImageElement>("#wordmark")!.src =
    theme === "night" ? wordmarkNightUrl : wordmarkPaperUrl;
}

/**
 * Remember and apply a theme, and mark the chosen button in the settings
 * window as pressed.
 *
 * @param theme - the theme to switch to.
 */
function setTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
  applyTokens(theme);
  {
    // The toggle shows the theme it switches to: a sun at night, a moon on paper.
    const toggle = document.querySelector<HTMLButtonElement>("#theme-toggle")!;
    const next = theme === "night" ? "Paper (light) theme" : "Night (dark) theme";
    toggle.setAttribute("aria-label", `Switch to the ${next}`);
    toggle.title = `Switch to the ${next}`;
    toggle.innerHTML = theme === "night" ? SUN_ICON : MOON_ICON;
  }
}

/** The library as it is on the server, for the editor to build on. */
let savedLibrary: LibraryType | null = null;

/** The deck and its pages. */
const deck = document.querySelector<HTMLElement>("#deck")!;

/**
 * One saved document as a full-screen page: its kind, name, sentence and
 * Morse code, centred both ways (SPEC section 8). The sentence reads as one
 * line with the keywords as coloured tokens; clicking a token opens the
 * document in the editor to change it.
 *
 * @param row - the document as the page shows it.
 * @returns the page element.
 */
function documentPage(row: { id: string; name: string; kind: string; code: string | undefined; parts: { kind: string; text: string }[] }): HTMLElement {
  const page = document.createElement("section");
  page.className = "page page-doc";
  page.dataset.documentId = row.id;
  const inner = document.createElement("div");
  inner.className = "page-inner doc-page";
  const kind = document.createElement("p");
  kind.className = "kind";
  kind.textContent = row.kind === "default" ? "Default" : "Custom";
  const name = document.createElement("h1");
  name.className = "doc-name";
  name.textContent = row.name;
  const sentence = document.createElement("p");
  sentence.className = "doc-sentence";
  // The keywords are the editor's own tokens — the same colours and the same
  // click that opens the editor — and "and", "or" and "for" read as the faint
  // hint words they are (SPEC section 8).
  for (const part of row.parts) {
    if (part.kind === "text") {
      sentence.append(document.createTextNode(part.text));
    } else if (part.kind === "hint") {
      const hint = document.createElement("span");
      hint.className = "hint-word";
      hint.textContent = part.text;
      sentence.append(hint);
    } else {
      const token = document.createElement("button");
      token.type = "button";
      token.className = `token token-${part.kind}`;
      token.textContent = part.text;
      token.setAttribute("aria-label", `${part.text}: click to edit this document`);
      token.addEventListener("click", () => openInEditor(row, inner));
      sentence.append(token);
    }
  }
  inner.append(kind, name, sentence);
  if (row.code !== undefined) {
    const code = document.createElement("p");
    code.className = "doc-code";
    code.textContent = row.code;
    inner.append(code);
  }
  inner.append(documentActions(row, inner));
  page.append(inner);
  return page;
}

/**
 * Edit a saved document in place, on its own page: the page's view is
 * hidden and a sentence editor takes its place. The draft keeps the
 * document's id and kind, so saving replaces it; the X closes the editor.
 *
 * @param row - the document to open, by id.
 * @param inner - the page body the editor opens in.
 */
function openInEditor(row: { id: string }, inner: HTMLElement): void {
  if (savedLibrary === null) return;
  const doc = [savedLibrary.default, ...savedLibrary.customs].find(
    (candidate): candidate is Document => candidate !== null && candidate.id === row.id,
  );
  if (doc === undefined || inner.querySelector(".inline-editor") !== null) return;
  // Edit in place: the page's own view steps aside and the editor takes its
  // place on the same page; saving redraws the deck, the X puts it back.
  const shown = Array.from(inner.children) as HTMLElement[];
  for (const child of shown) child.hidden = true;
  const holder = document.createElement("div");
  holder.className = "inline-editor";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn icon-btn editor-close";
  close.setAttribute("aria-label", "Stop editing");
  close.title = "Stop editing";
  close.textContent = "✕";
  close.addEventListener("click", () => {
    holder.remove();
    close.remove();
    for (const child of shown) child.hidden = false;
  });
  const host = document.createElement("div");
  holder.append(host);
  inner.append(close, holder);
  const editor = mountSentenceEditor(host, { library: () => savedLibrary, save: saveLibrary });
  editor.load(doc);
  host.querySelector<HTMLButtonElement>(".token")?.focus();
}

/**
 * The edit, upload and remove actions under a document's sentence (SPEC
 * section 8). Uploading is always its own action and always asks first;
 * removing the code takes two steps, the second stating that the card will
 * allow everything. Edit opens the document in the sentence editor, keeping
 * its id, so saving replaces it (SPEC section 8: the documents page is where
 * documents are created or edited).
 *
 * @param row - the document the page shows.
 * @param inner - the page body, where Edit opens the editor in place.
 * @returns the row of buttons and the confirmation panel.
 */
function documentActions(
  row: { id: string; name: string; kind: string; code: string | undefined; parts: { kind: string; text: string }[] },
  inner: HTMLElement,
): HTMLElement {
  const actions = document.createElement("div");
  actions.className = "doc-actions";

  const status = document.querySelector<HTMLElement>("#status")!;

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "btn icon-btn";
  editButton.innerHTML = EDIT_ICON;
  editButton.setAttribute("aria-label", "Edit");
  editButton.title = "Edit";
  editButton.addEventListener("click", () => openInEditor(row, inner));

  /** Send the upload and say what happened. */
  async function sendUpload(target: Record<string, unknown>, confirmToken?: string): Promise<void> {
    const response = await fetch("/admin/upload", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target, ...(confirmToken !== undefined ? { confirmToken } : {}) }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      result?: string;
      confirm?: { token: string; expiresAt: number };
      detail?: string;
      error?: string | { code?: string; detail?: string };
    };
    if (!response.ok) {
      const problem =
        typeof body.error === "string" ? body.error : (body.error?.detail ?? body.detail);
      status.textContent = problem ?? `The server answered ${response.status}.`;
      return;
    }
    if (body.result === "needs_confirm" && body.confirm !== undefined) {
      // Removing the code: the second step confirms it.
      return sendUpload(target, body.confirm.token);
    }
    if (body.result === "uploaded") {
      status.textContent = "Uploaded to the card.";
      return;
    }
    const detail = typeof body.error === "object" ? body.error?.detail : body.error;
    status.textContent = detail ?? `The upload ended with “${body.result ?? "nothing"}”.`;
  }

  const uploadButton = document.createElement("button");
  uploadButton.type = "button";
  uploadButton.className = "btn icon-btn";
  uploadButton.innerHTML = UPLOAD_ICON;
  uploadButton.setAttribute("aria-label", "Upload");
  uploadButton.title = "Upload";
  // The confirmation is a small window over a dark veil, like settings: the
  // name, the coloured sentence, then Cancel and Upload.
  const confirmPanel = document.createElement("dialog");
  confirmPanel.className = "confirm-dialog";
  confirmPanel.setAttribute("aria-label", "Confirm upload");
  const confirmKind = document.createElement("p");
  confirmKind.className = "kind";
  confirmKind.textContent = "Upload to the card";
  const confirmName = document.createElement("h2");
  confirmName.className = "confirm-name";
  confirmName.textContent = row.name;
  const confirmText = document.createElement("p");
  confirmText.className = "confirm-sentence";
  for (const part of row.parts) {
    const span = document.createElement("span");
    span.className = part.kind === "text" ? "" : part.kind === "hint" ? "hint-word" : `token token-${part.kind}`;
    span.textContent = part.text;
    confirmText.append(span);
  }
  const confirmRow = document.createElement("div");
  confirmRow.className = "confirm-row";
  const confirmYes = document.createElement("button");
  confirmYes.type = "button";
  confirmYes.className = "btn add-btn";
  confirmYes.textContent = "Upload";
  const confirmNo = document.createElement("button");
  confirmNo.type = "button";
  confirmNo.className = "btn";
  confirmNo.textContent = "Cancel";
  confirmRow.append(confirmNo, confirmYes);
  confirmPanel.append(confirmKind, confirmName, confirmText, confirmRow);
  confirmPanel.addEventListener("click", (event) => {
    // A click on the veil, outside the window, cancels.
    if (event.target === confirmPanel) confirmPanel.close();
  });

  uploadButton.addEventListener("click", () => {
    // Show the name, the sentence and the duration before asking (SPEC).
    confirmPanel.showModal();
    confirmYes.focus();
  });
  confirmYes.addEventListener("click", () => {
    confirmPanel.close();
    const target: Record<string, unknown> =
      row.kind === "default" ? { kind: "default" } : { kind: "custom", id: row.id };
    void withProgress(uploadButton, "Uploading to the card…", () => sendUpload(target));
  });
  confirmNo.addEventListener("click", () => {
    confirmPanel.close();
  });
  actions.append(editButton, uploadButton);

  if (row.kind !== "default") {
    // Deleting a custom document takes the same two steps: the first click
    // only arms the button and says what will happen.
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "btn icon-btn danger";
    deleteButton.innerHTML = DELETE_ICON;
    deleteButton.setAttribute("aria-label", "Delete this document");
    deleteButton.title = "Delete this document";
    let armed = false;
    deleteButton.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        deleteButton.classList.add("armed");
        deleteButton.setAttribute("aria-label", "Click again to delete this document");
        status.textContent = `Click the bin again to delete ${row.name}. It stays on the card until you upload again.`;
        return;
      }
      armed = false;
      deleteButton.classList.remove("armed");
      deleteButton.setAttribute("aria-label", "Delete this document");
      if (savedLibrary === null) return;
      const rest: LibraryType = {
        ...savedLibrary,
        customs: savedLibrary.customs.filter((doc) => doc.id !== row.id),
      };
      void (async () => {
        const problem = await saveLibrary(rest);
        if (problem !== undefined) status.textContent = problem;
      })();
    });
    actions.append(editButton, uploadButton, deleteButton);
  }

  if (row.kind === "default") {
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "btn icon-btn danger";
    removeButton.innerHTML = OPEN_ICON;
    removeButton.setAttribute("aria-label", "Allow everything");
    removeButton.title = "Allow everything on the card";
    let armed = false;
    removeButton.addEventListener("click", () => {
      if (!armed) {
        // Two steps; the second states that the card will allow everything.
        armed = true;
        removeButton.classList.add("armed");
        removeButton.setAttribute("aria-label", "Click again to allow everything on the card");
        status.textContent = "Click again: the card will allow everything, as it did before Dit.";
        return;
      }
      armed = false;
      removeButton.classList.remove("armed");
      removeButton.setAttribute("aria-label", "Allow everything");
      void withProgress(removeButton, "Allowing everything…", () => sendUpload({ kind: "open" }));
    });
    actions.append(removeButton);
  }
  const wrap = document.createElement("div");
  wrap.append(actions, confirmPanel);
  return wrap;
}

/** Draw the saved documents as pages, before the editor page. */
function draw(response: unknown): void {
  const status = document.querySelector<HTMLElement>("#status")!;
  let page;
  try {
    page = toPage(response as LibraryResponse);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "The saved library is invalid.";
    return;
  }
  savedLibrary = page.library;
  status.textContent = page.status.text;
  for (const old of deck.querySelectorAll(".page-doc")) old.remove();
  const editorPage = document.querySelector<HTMLElement>("#editor-page")!;
  for (const row of page.rows) {
    deck.insertBefore(documentPage(row), editorPage);
  }
  showSetupOrDeck(page.library !== null && page.library.default !== null);
  updatePageLabel();
}

/**
 * Show either the guided setup or the rest of the deck (SPEC section 8):
 * with no default saved the page shows only the setup, because nothing can
 * be uploaded without one. Devices and history live in the settings window,
 * not in the deck.
 *
 * @param hasDefault - whether the saved library has a default document.
 */
function showSetupOrDeck(hasDefault: boolean): void {
  document.querySelector<HTMLElement>("#setup-page")!.hidden = hasDefault;
  document.querySelector<HTMLElement>("#editor-page")!.hidden = !hasDefault;
  document.querySelector<HTMLButtonElement>("#add-document")!.hidden = !hasDefault;
  if (hasDefault) resetSetup();
}

/** The pages of the deck, in order; hidden pages do not count. */
function pages(): HTMLElement[] {
  return Array.from(deck.querySelectorAll<HTMLElement>(".page")).filter((page) => !page.hidden);
}

/** The index of the page in view. */
function currentIndex(): number {
  return Math.round(deck.scrollLeft / deck.clientWidth);
}

/**
 * Show that a document was saved and show it: the status line says so, the
 * deck moves to that document's own page, and the page label follows.
 *
 * @param id - the saved document's id.
 * @param name - the name it was saved under.
 */
function showSaved(id: string, name: string): void {
  const status = document.querySelector<HTMLElement>("#status")!;
  status.textContent = `Saved ${name}.`;
  const all = pages();
  const index = all.findIndex((page) => page.dataset.documentId === id);
  if (index >= 0) goToPage(index);
  updatePageLabel();
}

/** Move to a page of the deck. */
function goToPage(index: number): void {
  const all = pages();
  const clamped = Math.max(0, Math.min(index, all.length - 1));
  deck.scrollTo({ left: clamped * deck.clientWidth, behavior: "smooth" });
}

/** Keep the page label and the arrow buttons in step with the scroll. */
function updatePageLabel(): void {
  const all = pages();
  const index = currentIndex();
  const label = document.querySelector<HTMLElement>("#page-label")!;
  label.textContent = all.length > 0 ? `${index + 1} / ${all.length}` : "";
  document.querySelector<HTMLButtonElement>("#prev-page")!.disabled = index <= 0;
  document.querySelector<HTMLButtonElement>("#next-page")!.disabled = index >= all.length - 1;
  // No Add button while the new document page is the one in view.
  const editorPage = document.querySelector<HTMLElement>("#editor-page")!;
  document.querySelector<HTMLButtonElement>("#add-document")!.hidden =
    editorPage.hidden || all[index] === editorPage;
}

/** Show the sign-in page and clear the status line. */
function showLogin(message: string | null): void {
  document.querySelector<HTMLElement>("#login-page")!.hidden = false;
  deck.hidden = true;
  document.querySelector<HTMLElement>("#deck-nav")!.hidden = true;
  document.querySelector<HTMLElement>("#status")!.textContent = message ?? "Not signed in.";
  document.querySelector<HTMLInputElement>("#password")!.focus();
}

/** Hide the sign-in page and show the deck again. */
function hideLogin(): void {
  document.querySelector<HTMLElement>("#login-page")!.hidden = true;
  deck.hidden = false;
  document.querySelector<HTMLElement>("#deck-nav")!.hidden = false;
}

/** Load the library and draw it; show the sign-in page when not signed in. */
function load(): Promise<void> {
  return fetch("/admin/library")
    .then(async (response) => {
      if (response.status === 401) {
        showLogin(null);
        return;
      }
      if (!response.ok) {
        throw new Error(`The server answered ${response.status}.`);
      }
      hideLogin();
      draw(await response.json());
    })
    .catch((error: unknown) => {
      document.querySelector<HTMLElement>("#status")!.textContent =
        error instanceof Error ? error.message : "The server could not be reached.";
    })
    .then(() => undefined);
}

/** Send the password to `POST /admin/login` and load the library on success. */
function signIn(password: string): Promise<void> {
  const errorLine = document.querySelector<HTMLElement>("#login-error")!;
  errorLine.hidden = true;
  return fetch("/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  })
    .then(async (response) => {
      if (response.status === 401) {
        errorLine.textContent = "Wrong password.";
        errorLine.hidden = false;
        return;
      }
      if (!response.ok) {
        throw new Error(`The server answered ${response.status}.`);
      }
      return load();
    })
    .catch((error: unknown) => {
      errorLine.textContent =
        error instanceof Error ? error.message : "The server could not be reached.";
      errorLine.hidden = false;
    })
    .then(() => undefined);
}

/** The last preview the server sent, and the timer that debounces edits. */
let previewTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Send the draft to `POST /admin/preview` after a short pause and show the
 * sample results and the code (SPEC section 8).
 *
 * @param library - the library the draft would make, or `null` when incomplete.
 * @param target - the document the draft previews: the default, or one custom.
 */
function preview(library: LibraryType | null, target: PreviewTarget | null): void {
  if (previewTimer !== undefined) clearTimeout(previewTimer);
  const panel = document.querySelector<HTMLElement>("#preview-panel")!;
  const status = document.querySelector<HTMLElement>("#preview-status")!;
  if (library === null || target === null) {
    panel.hidden = false;
    status.textContent = "The sentence is not complete yet.";
    return;
  }
  previewTimer = setTimeout(() => {
    void fetch("/admin/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ library, target }),
    })
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { detail?: string };
          status.textContent = body.detail ?? `The server answered ${response.status}.`;
          return;
        }
        const body = (await response.json()) as {
          code: string;
          results: { cents: number; mcc: number; approved: boolean }[];
        };
        panel.hidden = false;
        status.textContent = "Unsaved changes — preview only, nothing saved.";
        const list = document.querySelector<HTMLElement>("#sample-results")!;
        list.replaceChildren(
          ...body.results.map((result) => {
            const item = document.createElement("li");
            item.textContent = `R${result.cents / 100}: ${result.approved ? "approved" : "declined"}`;
            item.className = result.approved ? "approved" : "declined";
            return item;
          }),
        );
        document.querySelector<HTMLElement>("#code-view")!.textContent = body.code;
      })
      .catch(() => {
        status.textContent = "The preview could not reach the server.";
      });
  }, 300);
}

// Night is the default; paper only when the owner picked it.
setTheme(localStorage.getItem(THEME_KEY) === "paper" ? "paper" : "night");

/** The starter the owner has chosen on the setup page, if any. */
let setupStarter: Starter | null = null;

/** Clear the setup page back to its first question. */
function resetSetup(): void {
  setupStarter = null;
  document.querySelector<HTMLElement>("#setup-amount-panel")!.hidden = true;
  document.querySelector<HTMLElement>("#setup-samples")!.replaceChildren();
  document.querySelector<HTMLInputElement>("#setup-cents")!.value = "";
  document.querySelector<HTMLButtonElement>("#setup-save")!.hidden = true;
  document.querySelector<HTMLElement>("#setup-upload-panel")!.hidden = true;
}

/** The amount the owner has typed on the setup page, in whole cents. */
function setupCents(): number | undefined {
  return amountFromInput(document.querySelector<HTMLInputElement>("#setup-cents")!.value);
}

/**
 * Show what the chosen default alone would approve and decline, by sending
 * the draft default through `POST /admin/preview` (SPEC section 8, guided
 * setup step 4). The Save button appears once the results are shown.
 */
async function setupSamples(): Promise<void> {
  const list = document.querySelector<HTMLElement>("#setup-samples")!;
  const saveButton = document.querySelector<HTMLButtonElement>("#setup-save")!;
  const cents = setupCents();
  if (setupStarter === null || (setupStarter === "under" && cents === undefined)) {
    list.replaceChildren();
    saveButton.hidden = true;
    return;
  }
  const library = setupLibrary(starterClauses(setupStarter, cents), savedLibrary?.customs ?? []);
  const response = await fetch("/admin/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ library, target: { kind: "default" } }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: string };
    const item = document.createElement("li");
    item.className = "declined";
    item.textContent = body.detail ?? `The server answered ${response.status}.`;
    list.replaceChildren(item);
    saveButton.hidden = true;
    return;
  }
  const body = (await response.json()) as { results: SampleResult[] };
  list.replaceChildren(
    ...body.results.map((result) => {
      const item = document.createElement("li");
      item.textContent = sampleLine(result);
      item.className = result.approved ? "approved" : "declined";
      return item;
    }),
  );
  saveButton.hidden = false;
}

/** One paired device as `GET /admin/devices` answers it. */
interface DeviceRow {
  /** The device id. */
  id: string;
  /** The name the owner gave it. */
  name: string;
  /** When it paired, as ISO text. */
  pairedAt: string;
  /** When it was revoked, as ISO text, or null. */
  revokedAt: string | null;
}

/** List the paired devices, newest pairing first, each with its state. */
async function refreshDevices(): Promise<void> {
  const list = document.querySelector<HTMLElement>("#device-list")!;
  const response = await fetch("/admin/devices");
  if (!response.ok) return;
  const devices = (await response.json()) as DeviceRow[];
  if (devices.length === 0) {
    const empty = document.createElement("li");
    empty.className = "muted-line";
    empty.textContent = "No devices paired yet.";
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(...devices.map(deviceRow));
}

/**
 * One device as a row of the list: its name, when it paired, and a Revoke
 * button while it still works (SPEC section 8, the Devices view).
 *
 * @param device - the device as the server lists it.
 * @returns the list item.
 */
function deviceRow(device: DeviceRow): HTMLElement {
  const item = document.createElement("li");
  item.className = "device-row";
  const name = document.createElement("span");
  name.className = "device-name";
  name.textContent = device.name;
  const paired = document.createElement("span");
  paired.className = "device-paired";
  paired.textContent = `paired ${new Date(device.pairedAt).toLocaleDateString()}`;
  item.append(name, paired);
  if (device.revokedAt !== null) {
    const revoked = document.createElement("span");
    revoked.className = "device-revoked";
    revoked.textContent = "Revoked";
    item.append(revoked);
    return item;
  }
  const revoke = document.createElement("button");
  revoke.type = "button";
  revoke.className = "btn danger";
  revoke.textContent = "Revoke";
  revoke.addEventListener("click", () => {
    void fetch(`/admin/devices/${device.id}`, { method: "DELETE" }).then(() => refreshDevices());
  });
  item.append(revoke);
  return item;
}

/** One audit row as `GET /admin/audit` answers it. */
interface AuditRow {
  /** When it happened, as ISO text. */
  at: string;
  /** Who or what did it: "owner" or "device". */
  actor: string;
  /** What it was about; a confirm token for the remove-code flow. */
  target: string;
  /** The result code, for example "uploaded". */
  result: string;
}

/**
 * List the audit log, newest first (SPEC section 8, the History view). The
 * confirm tokens are never shown (RULES.md R18): those rows read
 * “remove code”.
 */
async function refreshHistory(): Promise<void> {
  const list = document.querySelector<HTMLElement>("#audit-list")!;
  const response = await fetch("/admin/audit");
  if (!response.ok) return;
  const rows = (await response.json()) as AuditRow[];
  list.replaceChildren(
    ...rows.map((row) => {
      const item = document.createElement("li");
      const isConfirm = row.result === "confirm_issued" || row.result === "confirm_used";
      const target = isConfirm ? "remove code" : row.target;
      item.textContent = `${new Date(row.at).toLocaleString()} — ${row.actor} — ${target} — ${row.result.replaceAll("_", " ")}`;
      return item;
    }),
  );
}

document.querySelector<HTMLButtonElement>("#setup-nothing")!.addEventListener("click", () => {
  setupStarter = "nothing";
  document.querySelector<HTMLElement>("#setup-amount-panel")!.hidden = true;
  void setupSamples();
});
document.querySelector<HTMLButtonElement>("#setup-under")!.addEventListener("click", () => {
  setupStarter = "under";
  document.querySelector<HTMLElement>("#setup-amount-panel")!.hidden = false;
  document.querySelector<HTMLInputElement>("#setup-cents")!.focus();
  void setupSamples();
});
document.querySelector<HTMLInputElement>("#setup-cents")!.addEventListener("input", () => {
  void setupSamples();
});

// Saving the default offers “Upload default now” (SPEC section 8, guided
// setup step 5). The setup page stays up until the owner answers, so the
// offer is never missed.
document.querySelector<HTMLButtonElement>("#setup-save")!.addEventListener("click", () => {
  const library = setupLibrary(
    starterClauses(setupStarter ?? "nothing", setupCents()),
    savedLibrary?.customs ?? [],
  );
  void fetch("/admin/library", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(library),
  })
    .then(async (response) => {
      if (response.ok) {
        savedLibrary = library;
        document.querySelector<HTMLButtonElement>("#setup-save")!.hidden = true;
        const panel = document.querySelector<HTMLElement>("#setup-upload-panel")!;
        panel.hidden = false;
        document.querySelector<HTMLButtonElement>("#setup-upload-yes")!.focus();
        return;
      }
      if (response.status === 401) {
        showLogin("The session expired. Sign in again.");
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { detail?: string; error?: string };
      document.querySelector<HTMLElement>("#status")!.textContent =
        body.detail ?? body.error ?? `The server answered ${response.status}.`;
    })
    .catch(() => {
      document.querySelector<HTMLElement>("#status")!.textContent = "The server could not be reached.";
    });
});
document.querySelector<HTMLButtonElement>("#setup-upload-yes")!.addEventListener("click", () => {
  document.querySelector<HTMLElement>("#setup-upload-panel")!.hidden = true;
  void fetch("/admin/upload", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ target: { kind: "default" } }),
  })
    .then(async (response) => {
      const body = (await response.json().catch(() => ({}))) as {
        result?: string;
        error?: string | { detail?: string };
      };
      if (response.ok && body.result === "uploaded") {
        document.querySelector<HTMLElement>("#status")!.textContent = "Uploaded to the card.";
      } else {
        const detail = typeof body.error === "object" ? body.error?.detail : body.error;
        document.querySelector<HTMLElement>("#status")!.textContent =
          detail ?? `The upload ended with “${body.result ?? response.status}”.`;
      }
      return load();
    })
    .catch(() => {
      document.querySelector<HTMLElement>("#status")!.textContent = "The server could not be reached.";
    });
});
document.querySelector<HTMLButtonElement>("#setup-upload-no")!.addEventListener("click", () => {
  void load();
});

// The settings window: devices and history live here, not in the scrolling
// deck. Opening it refreshes both lists.
const settingsDialog = document.querySelector<HTMLDialogElement>("#settings-dialog")!;
document.querySelector<HTMLButtonElement>("#settings-button")!.addEventListener("click", () => {
  settingsDialog.showModal();
  void refreshDevices();
  void refreshHistory();
});
document.querySelector<HTMLButtonElement>("#settings-close")!.addEventListener("click", () => {
  settingsDialog.close();
});
document.querySelector<HTMLButtonElement>("#theme-toggle")!.addEventListener("click", () => {
  setTheme(localStorage.getItem(THEME_KEY) === "paper" ? "night" : "paper");
});
settingsDialog.addEventListener("click", (event) => {
  // Clicking the dimmed area around the window closes it.
  if (event.target === settingsDialog) settingsDialog.close();
});

// The Devices view: a one-time pairing code for 5 minutes, and the list of
// paired devices with their Revoke buttons.
document.querySelector<HTMLButtonElement>("#pair-button")!.addEventListener("click", () => {
  const line = document.querySelector<HTMLElement>("#pairing-code")!;
  void fetch("/admin/pairing-codes", { method: "POST" })
    .then(async (response) => {
      if (!response.ok) {
        document.querySelector<HTMLElement>("#status")!.textContent = `The server answered ${response.status}.`;
        return;
      }
      const body = (await response.json()) as { code: string; expiresAt: number };
      line.textContent = `One-time code: ${body.code} — it stops working at ${new Date(body.expiresAt).toLocaleTimeString()}.`;
      line.hidden = false;
    })
    .catch(() => {
      document.querySelector<HTMLElement>("#status")!.textContent = "The server could not be reached.";
    });
});

/**
 * Save the library and redraw the deck from the server.
 *
 * @param library - the library to save.
 * @returns an error message, or `undefined` when it saved (or the session
 *   ended and the sign-in page is shown).
 */
async function saveLibrary(library: LibraryType): Promise<string | undefined> {
    const response = await fetch("/admin/library", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(library),
    });
    if (response.ok) {
      await load();
      return undefined;
    }
    if (response.status === 401) {
      showLogin("The session expired. Sign in again.");
      return undefined;
    }
    const body = (await response.json().catch(() => ({}))) as { detail?: string; error?: string };
    return body.detail ?? body.error ?? `The server answered ${response.status}.`;
}

mountSentenceEditor(document.querySelector<HTMLElement>("#editor")!, {
  library: () => savedLibrary,
  changed: preview,
  save: saveLibrary,
  saved: showSaved,
});

document.querySelector<HTMLFormElement>("#login")!.addEventListener("submit", (event) => {
  event.preventDefault();
  const password = document.querySelector<HTMLInputElement>("#password")!.value;
  void signIn(password);
});

// Deck navigation: the buttons, the arrow keys, the scroll wheel, and the
// scroll itself. The Add button always jumps to the editor page, and the
// wheel moves one page at a time, so the deck works without a mouse.
document.querySelector<HTMLButtonElement>("#prev-page")!.addEventListener("click", () => goToPage(currentIndex() - 1));
document.querySelector<HTMLButtonElement>("#next-page")!.addEventListener("click", () => goToPage(currentIndex() + 1));
document.querySelector<HTMLButtonElement>("#add-document")!.addEventListener("click", () => goToPage(pages().length - 1));
deck.addEventListener("scroll", updatePageLabel, { passive: true });
let wheelLock = false;
deck.addEventListener(
  "wheel",
  (event) => {
    if (wheelLock || Math.abs(event.deltaY) < 20) return;
    // A page whose content is taller than the screen scrolls its own
    // content first; the wheel only changes pages when there is nothing to
    // scroll (SPEC section 8: one page at a time).
    const pageEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(".page");
    if (pageEl !== undefined && pageEl !== null && pageEl.scrollHeight > pageEl.clientHeight + 4) return;
    event.preventDefault();
    wheelLock = true;
    goToPage(currentIndex() + (event.deltaY > 0 ? 1 : -1));
    setTimeout(() => {
      wheelLock = false;
    }, 450);
  },
  { passive: false },
);
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "/") {
    event.preventDefault();
    const view = document.querySelector<HTMLElement>("#code-view")!;
    view.hidden = !view.hidden;
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target !== null && ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(target.tagName)) return;
  if (event.key === "ArrowRight") goToPage(currentIndex() + 1);
  if (event.key === "ArrowLeft") goToPage(currentIndex() - 1);
});

void load();