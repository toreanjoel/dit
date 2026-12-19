import tokens from "../../../design/tokens.json";
import type { Library as LibraryType } from "@dit/schema";
import { toPage, type LibraryResponse } from "./documents.js";
import { mountEditor } from "./editor-ui.js";
import "./styles.css";

/**
 * Wire the page to `GET /admin/library`: fetch the saved library, draw the
 * read-only list of sentences and the status line (SPEC section 5, task 12).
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
  root.setProperty("--font-title", `"${tokens.type.title.family}", serif`);
  root.setProperty("--font-prose", `"${tokens.type.prose.family}", serif`);
  root.setProperty("--font-mono", `"${tokens.type.code.family}", monospace`);
}

/** The library as it is on the server, for the editor to build on. */
let savedLibrary: LibraryType | null = null;

/** Draw the document list into the page. */
function draw(response: unknown): void {
  const status = document.querySelector<HTMLElement>("#status")!;
  const list = document.querySelector<HTMLElement>("#documents")!;
  let page;
  try {
    page = toPage(response as LibraryResponse);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "The saved library is invalid.";
    return;
  }
  savedLibrary = page.library;
  status.textContent = page.status.text;
  document.querySelector<HTMLElement>("#editor")!.hidden = false;
  list.replaceChildren(
    ...page.rows.map((row) => {
      const item = document.createElement("li");
      item.className = "document";
      const heading = document.createElement("h2");
      heading.textContent = row.name;
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent = row.kind;
      const code = document.createElement("span");
      code.className = "code";
      code.textContent = row.code ?? "";
      if (row.code === undefined) code.hidden = true;
      const sentence = document.createElement("p");
      sentence.className = "sentence";
      sentence.textContent = row.sentence;
      item.append(heading, kind, code, sentence);
      return item;
    }),
  );
}

/** Show the sign-in form and clear the status line. */
function showLogin(message: string | null): void {
  const form = document.querySelector<HTMLFormElement>("#login")!;
  form.hidden = false;
  document.querySelector<HTMLElement>("#status")!.textContent =
    message ?? "Not signed in.";
  form.querySelector<HTMLInputElement>("#password")!.focus();
}

/** Hide the sign-in form again. */
function hideLogin(): void {
  document.querySelector<HTMLFormElement>("#login")!.hidden = true;
}

/** Load the library and draw it; show the sign-in form when not signed in. */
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

applyTokens();
mountEditor(document.querySelector<HTMLElement>("#editor")!, {
  library: () => savedLibrary,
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
void load();