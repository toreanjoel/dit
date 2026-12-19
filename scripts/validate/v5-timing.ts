// Check V5: does a timed document end by itself while the default keeps working?
//
// Builds a program with a custom clause that expires one minute from now,
// saves and publishes it, then simulates a purchase just before and just
// after the end. The default clause must approve at both moments.
// Runs against the real API, so it needs .env and takes about 70 seconds.
//
//   pnpm validate:v5
//
// Only masked output is printed.

import { compile } from "@dit/compiler";
import { createCardApi } from "@dit/investec";
import type { Library } from "@dit/schema";
import { scrubCardKey } from "./mask.js";

/** A library: default under R300, plus a custom document ending in a minute. */
const LIBRARY: Library = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    name: "Default",
    kind: "default",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 30000 }] }],
  },
  customs: [
    {
      id: "preset",
      name: "Preset",
      kind: "custom",
      clauses: [
        {
          conditions: [
            { type: "amount", op: "under", cents: 80000 },
            { type: "shop", shop: "groceries" },
          ],
        },
      ],
    },
  ],
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: createCardApi("live") reports what is missing.
}

const api = await createCardApi("live");
const now = Date.now();
const end = now + 60_000;
const { code } = compile(LIBRARY, { kind: "custom", id: "preset", expiresAt: end }, now);
const customBuy = { amountCents: 50000, merchantCategoryCode: "5411" };
const defaultBuy = { amountCents: 20000, merchantCategoryCode: "5812" };

try {
  const before = await api.simulate(code, customBuy);
  const approved = before[0]?.authorizationApproved;
  console.log(`before the end (${new Date(end).toISOString()}): custom approved: ${String(approved)}`);
} catch (error) {
  console.log(`simulate refused - ${scrubCardKey(error instanceof Error ? error.message : String(error))}`);
  process.exit(1);
}

console.log("waiting for the end time...");
await sleep(end - Date.now() + 5_000);

const afterCustom = await api.simulate(code, customBuy);
const afterDefault = await api.simulate(code, defaultBuy);
const customResult = afterCustom[0]?.authorizationApproved;
const defaultResult = afterDefault[0]?.authorizationApproved;
console.log(`after the end: custom approved: ${String(customResult)} (want false)`);
console.log(`after the end: default approved: ${String(defaultResult)} (want true)`);

const codeId = await api.saveCode(code);
await api.publishCode(codeId);
console.log("saved and published the preset so the card is left in a usable state.");
process.exit(customResult === false && defaultResult === true ? 0 : 1);