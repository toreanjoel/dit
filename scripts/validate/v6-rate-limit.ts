// Check V6: are there rate limits on save and publish, and how long does a
// token last?
//
// Uploads the same program many times, one upload per gap, and prints the
// result of each. Note any refusals and the time they came.
// Runs against the real API, so it needs .env. The spec's run is ten uploads
// over ten minutes (a 60 s gap); a quick sanity run is possible with a
// shorter gap.
//
//   pnpm validate:v6                    ten uploads, 60 s apart
//   pnpm validate:v6 3 5                three uploads, 5 s apart
//
// Only masked output is printed.

import { compile } from "@dit/compiler";
import { createCardApi } from "@dit/investec";
import type { Library } from "@dit/schema";
import { scrubCardKey } from "./mask.js";

/** A tiny valid library: one default clause, no customs. */
const LIBRARY: Library = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    name: "Default",
    kind: "default",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 30000 }] }],
  },
  customs: [],
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const count = process.argv[2] ? Number(process.argv[2]) : 10;
const gapSeconds = process.argv[3] ? Number(process.argv[3]) : 60;
if (!Number.isInteger(count) || count < 1 || !Number.isFinite(gapSeconds) || gapSeconds < 0) {
  console.log("Usage: pnpm validate:v6 [count] [gap-seconds]");
  process.exit(1);
}

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: createCardApi("live") reports what is missing.
}

const api = await createCardApi("live");
const started = Date.now();
let refusals = 0;

for (let i = 1; i <= count; i += 1) {
  const at = new Date().toISOString();
  const { code } = compile(LIBRARY, { kind: "default" }, Date.now());
  try {
    const codeId = await api.saveCode(code);
    await api.publishCode(codeId);
    console.log(`${at} upload ${i}/${count}: ok`);
  } catch (error) {
    refusals += 1;
    console.log(`${at} upload ${i}/${count}: REFUSED - ${scrubCardKey(error instanceof Error ? error.message : String(error))}`);
  }
  if (i < count) await sleep(gapSeconds * 1000);
}

const minutes = ((Date.now() - started) / 60_000).toFixed(1);
console.log(`${count} uploads over ${minutes} minutes, ${refusals} refusals.`);
console.log("Record the result in KNOWLEDGE.md: rate limits and token lifetime.");
process.exit(0);