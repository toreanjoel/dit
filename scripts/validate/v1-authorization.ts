// Check V1: what does card code receive in `authorization`?
//
// The Investec simulator is where this runs; CardApi.simulate only exists
// from task 6. So this script has two modes:
//
//   pnpm validate:v1              print the card code to paste into the
//                                 simulator (it logs the whole authorization)
//   pnpm validate:v1 file.json    take the authorization JSON you copied out
//                                 of the simulator run, mask it, and confirm
//                                 the exact field paths read() will use.
//                                 "-" reads from stdin instead of a file.
//
// Nothing here talks to Investec.
import { readFileSync } from "node:fs";
import { maskDeep } from "./mask.js";

/** The card code to paste into the simulator. Keep in sync with KNOWLEDGE.md. */
export const V1_SIMULATOR_CODE = `const beforeTransaction = async (authorization) => {
  console.log("now", Date.now(), new Date().toISOString());
  console.log("auth", JSON.stringify(authorization));
  return true;
};
const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};`;

/**
 * Confirm the field paths read() depends on and report their types.
 *
 * @param auth The parsed authorization object from the simulator.
 * @returns One report line per checked path.
 */
export function reportFieldPaths(auth: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const amount = auth["centsAmount"];
  lines.push(
    `centsAmount: ${describe(amount)} -> read() uses Number(authorization.centsAmount)`,
  );
  const merchant = auth["merchant"] as Record<string, unknown> | undefined;
  const category = merchant?.["category"] as Record<string, unknown> | undefined;
  const code = category?.["code"];
  lines.push(
    `merchant.category.code: ${describe(code)} -> read() uses Number(authorization.merchant.category.code)`,
  );
  lines.push(`merchant.category.key: ${describe(category?.["key"])} (readable name; build ignores it)`);
  lines.push(`merchant.country.code: ${describe((merchant?.["country"] as Record<string, unknown> | undefined)?.["code"])} (available; v1 does not use it)`);
  return lines;
}

/** Describe a value's type for the report. */
function describe(value: unknown): string {
  if (value === undefined) return "MISSING";
  return `${typeof value} (${JSON.stringify(value)})`;
}

function readInput(): string {
  const arg = process.argv[2];
  if (arg === "-") return readFileSync(0, "utf8");
  if (arg) return readFileSync(arg, "utf8");
  return "";
}

const input = readInput();
if (!input) {
  console.log("Card code to paste into the Investec simulator (check V1):\n");
  console.log(V1_SIMULATOR_CODE);
  console.log(`
After the run, copy the JSON after "auth" into a file and run:
  pnpm validate:v1 auth.json      (or: pbpaste | pnpm validate:v1 -)
`);
  process.exit(0);
}

/**
 * Pull the authorization object out of pasted text. Accepts a bare JSON
 * object, or a log line like `auth {"...": ...}` with anything after it.
 *
 * @param text Whatever was copied out of the simulator.
 * @returns The parsed object, or null when no object could be found.
 */
export function extractAuthorization(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
    } else if (ch === "\\") {
      escaped = true;
    } else if (ch === '"') {
      inString = !inString;
    } else if (!inString && ch === "{") {
      depth++;
    } else if (!inString && ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Search a parsed simulator execution view for the authorization object.
 * The V1 code logs it inside a log line like `auth {...}`; this walks the
 * whole object and finds the first log string that parses as one.
 *
 * @param parsed Any parsed JSON from the simulator's execution view.
 * @returns The authorization object, or null when none is found.
 */
export function findAuthorizationInLogs(parsed: unknown): unknown {
  if (typeof parsed === "string") {
    const match = /auth\s*(\{[\s\S]*)/.exec(parsed);
    if (!match) return null;
    const inner = extractAuthorization(match[1] as string);
    return looksLikeAuthorization(inner) ? inner : null;
  }
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const found = findAuthorizationInLogs(item);
      if (found !== null) return found;
    }
    return null;
  }
  if (parsed !== null && typeof parsed === "object") {
    for (const child of Object.values(parsed as Record<string, unknown>)) {
      const found = findAuthorizationInLogs(child);
      if (found !== null) return found;
    }
  }
  return null;
}

/** True when the value has the fields read() depends on. */
function looksLikeAuthorization(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    ("centsAmount" in value || "merchant" in value)
  );
}

let auth: unknown;
try {
  auth = JSON.parse(input);
} catch {
  auth = extractAuthorization(input);
}

if (auth !== null && typeof auth === "object" && !looksLikeAuthorization(auth)) {
  // Likely the full simulator execution view; dig the auth line out of the logs.
  const fromLogs = findAuthorizationInLogs(auth);
  if (fromLogs !== null) {
    console.log("Found the authorization inside the simulator's execution logs.\n");
    auth = fromLogs;
  }
}

if (auth === null || auth === undefined) {
  console.log("Could not find a JSON object in the input. Copy the text after \"auth\", the { ... } part.");
  process.exit(1);
}

if (auth === null || typeof auth !== "object" || Array.isArray(auth)) {
  console.log("The input is not a JSON object.");
  process.exit(1);
}

const masked = maskDeep(auth);
console.log("Masked authorization (safe to record in KNOWLEDGE.md):\n");
console.log(JSON.stringify(masked, null, 2));
console.log("\nField paths read() depends on:");
for (const line of reportFieldPaths(auth as Record<string, unknown>)) {
  console.log(`  ${line}`);
}

const amount = (auth as Record<string, unknown>)["centsAmount"];
const merchant = (auth as Record<string, unknown>)["merchant"] as Record<string, unknown> | undefined;
const code = (merchant?.["category"] as Record<string, unknown> | undefined)?.["code"];
const ok = typeof amount === "string" && typeof code === "string";
console.log(ok ? "\nV1 paths confirmed: both values are strings." : "\nV1 FAILED: expected strings.");
process.exit(ok ? 0 : 1);