import type { CardApi } from "@dit/investec";
import { compile, readCardData } from "@dit/compiler";
import type { CardDataType, Library } from "@dit/schema";

/** What the card is running, as the apps show it (docs/SPEC.md section 7). */
export interface CardStatus {
  /** Which program the card is running. */
  program: "default" | "custom" | "open" | "foreign";
  /** The custom document on the card, when one is. */
  custom?: { id: string; name: string; expiresAt: number | null };
  /** Whether the default clauses on the card equal the saved default's. */
  defaultCurrent: boolean;
  /** When the card was read, in epoch milliseconds. */
  checkedAt: number;
}

/** How long a status answer is reused, so the apps can ask freely. */
const CACHE_MS = 10_000;

/**
 * Work out what the card is running, from the published code alone.
 *
 * Nothing about the card is stored on the server (RULES.md R6): the code is
 * read, parsed and worked out every time.
 *
 * @param api - the Investec client.
 * @param library - the saved library, used to compare the default clauses.
 * @param now - the clock, in epoch milliseconds.
 * @returns the status of the card.
 */
export async function readStatus(
  api: CardApi,
  library: Library,
  now: number,
): Promise<CardStatus> {
  const published = (await api.getPublishedCode()).join("");
  const data = readCardData(published);
  if (data === null) return { program: "foreign", defaultCurrent: false, checkedAt: now };

  if (data.mode === "open") {
    return { program: "open", defaultCurrent: false, checkedAt: now };
  }

  const expected = library.default === null ? [] : compiledDefaultClauses(library, now);
  const defaultCurrent = sameClauses(data.default, expected);

  if (data.custom === null) {
    return { program: "default", defaultCurrent, checkedAt: now };
  }
  const live = data.custom.expiresAt === null || now < data.custom.expiresAt;
  if (!live) return { program: "default", defaultCurrent, checkedAt: now };
  const document = library.customs.find((doc) => doc.id === data.custom?.id);
  return {
    program: "custom",
    custom: {
      id: data.custom.id,
      name: document?.name ?? data.custom.id,
      expiresAt: data.custom.expiresAt,
    },
    defaultCurrent,
    checkedAt: now,
  };
}

/**
 * The status of the card, reusing an answer from the last 10 seconds.
 *
 * The cache is checked when a request arrives; there is no timer that clears
 * it (RULES.md R6).
 *
 * @param api - the Investec client.
 * @param library - the saved library.
 * @param cache - the in-memory cache held by the server.
 * @param now - the clock, in epoch milliseconds.
 * @returns the status, cached or freshly read.
 */
export async function statusCached(
  api: CardApi,
  library: Library,
  cache: Map<string, { status: CardStatus; expiresAt: number }>,
  now: number,
): Promise<CardStatus> {
  const entry = cache.get("status");
  if (entry !== undefined && entry.expiresAt > now) return entry.status;
  const status = await readStatus(api, library, now);
  cache.set("status", { status, expiresAt: now + CACHE_MS });
  return status;
}

/** The clauses the saved default compiles to, for comparison with the card. */
function compiledDefaultClauses(library: Library, now: number): CardDataType["default"] {
  if (library.default === null) return [];
  return compile(library, { kind: "default" }, now).data.default;
}

/** Compare two clause lists, ignoring the moments they were made. */
function sameClauses(
  a: readonly CardDataType["default"][number][],
  b: readonly CardDataType["default"][number][],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((clause, index) => {
    const other = b[index];
    if (other === undefined) return false;
    return clause.limit === other.limit && sameList(clause.mcc, other.mcc);
  });
}

/** Compare two nullable number lists. */
function sameList(
  a: readonly number[] | null,
  b: readonly number[] | null,
): boolean {
  if (a === null || b === null) return a === b;
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}