import tokens from "../../../design/tokens.json";
import { toPage, type LibraryResponse } from "./documents.js";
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
  status.textContent = page.status.text;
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

applyTokens();
fetch("/admin/library")
  .then(async (response) => {
    if (response.status === 401) {
      document.querySelector<HTMLElement>("#status")!.textContent =
        "Not signed in. Sign in on the server to see the documents.";
      return;
    }
    if (!response.ok) {
      throw new Error(`The server answered ${response.status}.`);
    }
    draw(await response.json());
  })
  .catch((error: unknown) => {
    document.querySelector<HTMLElement>("#status")!.textContent =
      error instanceof Error ? error.message : "The server could not be reached.";
  });