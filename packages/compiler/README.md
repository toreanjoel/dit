# @dit/compiler

The compiler: `compile()` turns the library and an upload target into the one
JavaScript program for the card, `evaluate()` runs that program locally against
a sample purchase, and `readCardData()` parses the data line back out of code
read from the card. The program's logic is the fixed `template.js`; only the
one `const DIT = ` line changes between uploads.

Setup: see [docs/SETUP.md](../../docs/SETUP.md).

Test: `pnpm test` runs `packages/compiler/test/compiler.test.ts` (snapshots,
sample purchase table, expiry edge, open program, malformed input, round trip,
property test).