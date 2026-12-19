// The compiler: one pure function turns the library and an upload target into
// one JavaScript program for the card (docs/SPEC.md section 6). The program's
// logic is the fixed template; only the one data line changes, and it is
// written with JSON.stringify from schema-checked values.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import {
  CardData,
  mccsFor,
  type CardDataType,
  type Clause,
  type CustomDocument,
  type Library,
  type SamplePurchaseType,
} from "@dit/schema";

/** What to upload: the default alone, the default plus one custom document, or open. */
export type UploadTarget =
  | { kind: "default" }
  | { kind: "custom"; id: string; expiresAt?: number }  // expiresAt is passed only on a re-upload
  | { kind: "open" };

/** The sample purchase schema, re-exported for callers of `evaluate`. */
export type SamplePurchase = SamplePurchaseType;

/** The path of the fixed card program template. */
const TEMPLATE_PATH = fileURLToPath(new URL("../template.js", import.meta.url));

/** The one data line in the template: exactly one line starts with "const DIT = " and ends with ";". */
const DATA_LINE = /^const DIT = (.*);$/m;

/** Turn one document clause into one card clause (docs/SPEC.md section 6). */
function toCardClause(clause: Clause): CardDataType["default"][number] {
  let limit: number | null = null;
  let mcc: number[] | null = null;
  for (const condition of clause.conditions) {
    if (condition.type === "amount") {
      // "under R800" is cents < 80000; "up to R800" is cents <= 80000, written as limit 80001.
      limit = condition.op === "under" ? condition.cents : condition.cents + 1;
    } else {
      mcc = [...mccsFor(condition.shop)];
    }
  }
  return { limit, mcc };
}

/** Build the one data line for the target (docs/SPEC.md section 6, compile rules). */
function buildData(library: Library, target: UploadTarget, now: number): CardDataType {
  if (target.kind === "open") {
    return { v: 1, mode: "open", uploadedAt: now, default: [], custom: null };
  }
  const defaults = library.default!.clauses.map(toCardClause);
  if (target.kind === "default") {
    return { v: 1, mode: "documents", uploadedAt: now, default: defaults, custom: null };
  }
  const document: CustomDocument | undefined = library.customs.find((doc) => doc.id === target.id);
  if (document === undefined) {
    throw new Error(`unknown custom document "${target.id}".`);
  }
  const expiresAt =
    target.expiresAt !== undefined
      ? target.expiresAt
      : document.minutes !== undefined
        ? now + document.minutes * 60_000
        : null;
  return {
    v: 1,
    mode: "documents",
    uploadedAt: now,
    default: defaults,
    custom: { id: document.id, clauses: document.clauses.map(toCardClause), expiresAt },
  };
}

/**
 * Compile the library and an upload target into the one card program.
 * The same inputs always produce byte-identical code.
 * @param library the schema-checked library; it must have a default document.
 * @param target what to upload: the default, one custom document, or open.
 * @param now epoch milliseconds, passed in so the output is deterministic.
 * @returns the code, its SHA-256 hash, and the data line it contains.
 * @throws if the library has no default, or the custom target names no document.
 */
export function compile(
  library: Library,
  target: UploadTarget,
  now: number,
): { code: string; hash: string; data: CardDataType } {
  if (library.default === null) {
    throw new Error("no_default: a default document is required for every upload.");
  }
  const data = CardData.parse(buildData(library, target, now));
  const template = readFileSync(TEMPLATE_PATH, "utf8");
  if (!DATA_LINE.test(template)) {
    throw new Error("the template has no data line.");
  }
  // A function replacement, so "$" in the JSON is never treated as a pattern.
  const code = template.replace(DATA_LINE, () => `const DIT = ${JSON.stringify(data)};`);
  const hash = createHash("sha256").update(code).digest("hex");
  return { code, hash, data };
}

/**
 * Run compiled card code locally (node:vm) against one sample purchase.
 * Mirrors `beforeTransaction`: any error declines (docs/SPEC.md section 6).
 * @param code the compiled card program.
 * @param purchase the sample purchase: an amount in cents and a merchant category code.
 * @param now epoch milliseconds the card's clock reads at the purchase.
 * @returns whether the purchase would be approved.
 */
export function evaluate(code: string, purchase: SamplePurchase, now: number): boolean {
  const authorization = {
    centsAmount: String(purchase.cents),
    merchant: { category: { code: String(purchase.mcc) } },
  };
  // decide(authorization, now) inside the same try/catch the card program uses.
  const script = `${code}\ntry { decide(__authorization, __now); } catch (error) { false; }`;
  return Boolean(runInNewContext(script, { __authorization: authorization, __now: now }));
}

/**
 * Parse the DIT line out of code read back from the card.
 * @param code the code as the Investec API returns it.
 * @returns the card data, or null if the code is not Dit's or does not parse.
 */
export function readCardData(code: string): CardDataType | null {
  const match = DATA_LINE.exec(code);
  if (match === null || match[1] === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(match[1]);
  } catch {
    return null;
  }
  const parsed = CardData.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export type { CardDataType, Library, Document } from "@dit/schema";