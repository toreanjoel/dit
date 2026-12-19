// Check V4: does the read-back return exactly what was saved?
//
// Save, publish, read back, compare the DIT line. Runs against the real API,
// so it needs .env (RULES.md R14) and a programmable card.
//
//   pnpm validate:v4
//
// The card key and any credentials are never printed; only masked output.

import { compile, readCardData } from "@dit/compiler";
import { createCardApi } from "@dit/investec";
import type { Library } from "@dit/schema";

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

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: createCardApi("live") reports what is missing.
}

const api = await createCardApi("live");
const { code, hash } = compile(LIBRARY, { kind: "default" }, Date.now());
console.log(`compiled ${code.length} bytes, sha256 ${hash.slice(0, 12)}...`);

const codeId = await api.saveCode(code);
console.log(`saved as ${codeId.slice(0, 8)}...`);
await api.publishCode(codeId);
console.log("published.");

const published = await api.getPublishedCode();
if (published.length === 0) {
  console.log("FAIL: nothing came back from the read.");
  process.exit(1);
}
const readBack = published.join("");
const sameBytes = readBack === code;
const sentData = readCardData(code);
const readData = readCardData(readBack);
const sameData = JSON.stringify(sentData) === JSON.stringify(readData);
console.log(`byte-identical: ${sameBytes ? "yes" : "no"}  DIT data equal: ${sameData ? "yes" : "no"}`);
if (sentData !== null && readData !== null) {
  console.log(`DIT line: ${JSON.stringify(readData)}`);
}
process.exit(sameBytes || sameData ? 0 : 1);