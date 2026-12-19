# @dit/investec

The Investec client behind one `CardApi` interface, so the rest of Dit never
knows whether it is talking to the real API or a mock. The live side wraps the
`investec-api` library (pinned, MIT); the mock side is a real runtime client
with no network.

## How to run it

There is nothing to run here on its own; use `pnpm validate` in the project
root (see `docs/SETUP.md`). Credentials come from `.env`, never from code.

## How to test it

`pnpm test` from the project root. Tests use a fake version of the library and
a fixture (`test/fixtures/cards.json`), so they never touch the network. Only
`listCards` works so far; the other four `CardApi` methods throw until task 6.