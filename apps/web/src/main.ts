import tokens from "../../../design/tokens.json";
import wordmarkUrl from "../../../design/Brand/Wordmark-on-Paper.svg";
import type { Library as LibraryType } from "@dit/schema";
import { toPage, type LibraryResponse } from "./documents.js";
import { mountSentenceEditor } from "./sentence-editor.js";
import "./styles.css";

/**
 * The documents page (SPEC section 8): a full-screen deck of pages. Each
 * saved document is one page, centred both ways, and the last page is the
 * sentence editor. Scroll or use the arrows to move between pages, left and
 * right; every button on the page shares one look.
 */

/** Apply the design tokens (design/tokens.json) as CSS custom properties. */
function applyTokens(): void {
  const paper = tokens.colour.paper;
  const root = document.documentElement.style;
  root.setProperty("--paper", paper.paper);
  root.setProperty("--ink", paper.ink);
  root.setProperty("--muted", paper.muted);
  root.setProperty("--hairline", paper.hairline);
  root.setProperty("--code-surface", paper["code-surface"]);
  root.setProperty("--money", paper.money);
  root.setProperty("--category", paper.category);
  root.setProperty("--time", paper.time);
  root.setProperty("--morse", paper.morse);
  root.setProperty("--font-title", `"${tokens.type.title.family}", serif`);
  root.setProperty("--font-prose", `"${tokens.type.prose.family}", serif`);
  root.setProperty("--font-mono", `"${tokens.type.code.family}", monospace`);
}

/** The library as it is on the server, for the editor to build on. */
let savedLibrary: LibraryType | null = null;

/** The deck and its pages. */
const deck = document.querySelector<HTMLElement>("#deck")!;

/**
 * One saved document as a full-screen page: its kind, name, sentence and
 * Morse code, centred both ways (SPEC section 8).
 *
 * @param row - the document as the page shows it.
 * @returns the page element.
 */
function documentPage(row: { name: string; kind: string; code: string | undefined; parts: { kind: string; text: string }[] }): HTMLElement {
  const page = document.createElement("section");
  page.className = "page page-doc";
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
  // The keywords are coloured, the same colours the editor's tokens use, so
  // a saved document and a draft look alike (SPEC section 8).
  for (const part of row.parts) {
    if (part.kind === "text") {
      sentence.append(document.createTextNode(part.text));
    } else {
      const span = document.createElement("span");
      span.className = `part part-${part.kind}`;
      span.textContent = part.text;
      sentence.append(span);
    }
  }
  inner.append(kind, name, sentence);
  if (row.code !== undefined) {
    const code = document.createElement("p");
    code.className = "doc-code";
    code.textContent = row.code;
    inner.append(code);
  }
  page.append(inner);
  return page;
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
  updatePageLabel();
}

/** The pages of the deck, in order. */
function pages(): HTMLElement[] {
  return Array.from(deck.querySelectorAll<HTMLElement>(".page"));
}

/** The index of the page in view. */
function currentIndex(): number {
  return Math.round(deck.scrollLeft / deck.clientWidth);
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
 * @param documentId - the id the draft document would have.
 */
function preview(library: LibraryType | null, documentId: string | null): void {
  if (previewTimer !== undefined) clearTimeout(previewTimer);
  const panel = document.querySelector<HTMLElement>("#preview-panel")!;
  const status = document.querySelector<HTMLElement>("#preview-status")!;
  if (library === null || documentId === null) {
    panel.hidden = false;
    status.textContent = "The sentence is not complete yet.";
    return;
  }
  previewTimer = setTimeout(() => {
    void fetch("/admin/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ library, target: { kind: "custom", id: documentId } }),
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

applyTokens();
document.querySelector<HTMLImageElement>("#wordmark")!.src = wordmarkUrl;
mountSentenceEditor(document.querySelector<HTMLElement>("#editor")!, {
  library: () => savedLibrary,
  changed: preview,
  save: async (library) => {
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
  },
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