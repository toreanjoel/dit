// Task 2 check: list the cards on the account, numbers masked. Read-only.
// Run with: pnpm validate          (mock mode, no credentials needed)
//           pnpm validate --live   (real API; needs .env)
//           add --show-key to print a full card key instead of a masked one.
import { createCardApi } from "@dit/investec";

const args = process.argv.slice(2);
const showKey = args.includes("--show-key");
const mode = args.includes("--live") ? "live" : "mock";

// Load .env if it exists. Never printed, never committed.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file. Fine for mock mode; live mode reports what is missing.
}

const env = { ...process.env };
if (mode === "live" && env.DIT_INVESTEC_MODE === "mock") {
  console.log("DIT_INVESTEC_MODE=mock in .env. Use DIT_INVESTEC_MODE=live, or drop --live.");
  process.exit(1);
}

let cards;
try {
  const api = await createCardApi(mode === "live" ? "live" : "mock", { env });
  cards = await api.listCards();
} catch (error) {
  console.log(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

if (cards.length === 0) {
  console.log("No cards found on this account.");
  process.exit(0);
}

for (const card of cards) {
  const key = showKey
    ? card.cardKey
    : `${"*".repeat(Math.max(0, card.cardKey.length - 4))}${card.cardKey.slice(-4)}`;
  console.log(
    `key ${key}  number ${card.maskedNumber}  programmable ${card.isProgrammable}  status ${card.status}`,
  );
}