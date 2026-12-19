// Check V2: can card code read the time, and how far is its clock from ours?
//
// The Investec simulator is where this runs; CardApi.simulate only exists
// from task 6. So this script has two modes:
//
//   pnpm validate:v2                    print the card code to paste into the
//                                       simulator (it logs Date.now())
//   pnpm validate:v2 <card-ms> [our-ms] compare a card timestamp (the number
//                                       from the simulator log) with our clock.
//                                       our-ms defaults to now; pass it when
//                                       you noted our time at the run.
//
// Nothing here talks to Investec.

/** The card code to paste into the simulator. Keep in sync with KNOWLEDGE.md. */
export const V2_SIMULATOR_CODE = `const beforeTransaction = async (authorization) => {
  console.log("card-now", Date.now(), new Date().toISOString());
  return true;
};
const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};`;

/**
 * Compare a card timestamp with a local timestamp.
 *
 * @param cardMs The milliseconds the card's Date.now() reported.
 * @param ourMs Our clock at (or near) the same moment. Defaults to now.
 * @returns The offset in milliseconds, card minus ours.
 */
export function clockOffset(cardMs: number, ourMs: number = Date.now()): number {
  return cardMs - ourMs;
}

const arg1 = process.argv[2];
if (!arg1) {
  console.log("Card code to paste into the Investec simulator (check V2):\n");
  console.log(V2_SIMULATOR_CODE);
  console.log(`
Run the simulation, note our clock at the same moment (pnpm validate:v2 prints
it below), then compare:
  pnpm validate:v2 <card-ms> [our-ms]

A large offset becomes a margin when the server writes an end time.
`);
  process.exit(0);
}

const cardMs = Number(arg1);
if (!Number.isFinite(cardMs) || cardMs <= 0) {
  console.log("First argument must be the card's millisecond timestamp.");
  process.exit(1);
}
const ourMs = process.argv[3] ? Number(process.argv[3]) : Date.now();
if (!Number.isFinite(ourMs)) {
  console.log("Second argument must be a millisecond timestamp.");
  process.exit(1);
}

const offset = clockOffset(cardMs, ourMs);
console.log(`card clock:  ${cardMs}  (${new Date(cardMs).toISOString()})`);
console.log(`our clock:   ${ourMs}  (${new Date(ourMs).toISOString()})`);
console.log(`offset:      ${offset} ms (card minus ours)`);
console.log(
  Math.abs(offset) < 60_000
    ? "Clocks agree within a minute; a small margin is enough."
    : "Large offset: add it as a margin when writing end times.",
);