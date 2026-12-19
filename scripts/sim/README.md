# scripts/sim

The simulator stands in for the phone and the watch, so one command proves the
whole path works: pairing, resolving a Morse code, uploading and reading the
card back. It talks HTTP to a running server and signs every request exactly as
a device does.

## How to run it

1. Start the server: `pnpm server` (mock mode is enough).
2. `pnpm sim pairing-code` prints a one-time code.
3. `pnpm sim pair <code>` pairs the simulator and saves its identity.
4. `pnpm sim code ...--` resolves a Morse code.
5. `pnpm sim upload takeaways` uploads a document; `pnpm sim upload default` uploads the default.
6. `pnpm sim status` reads the card back.
7. `pnpm sim show <default|document-id>` prints the compiled program, to paste into the Investec IDE and simulate a purchase against.

Point it elsewhere with `DIT_SIM_URL`, for example `DIT_SIM_URL=http://127.0.0.1:9000 pnpm sim status`.

## How to test it

`apps/server/test/e2e.test.ts` starts the server on a free port and runs the
same path over HTTP against the mock card, including the refusal of an unsigned
request, a replayed nonce and a repeated `requestId`.
