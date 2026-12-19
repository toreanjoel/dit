# apps/web

The documents page: a small Vite + TypeScript app that shows the saved library
as sentences and writes new documents as editable text — tokens in the
sentence, hint words to grow it (tasks 12–14). Colours and fonts come from
`design/tokens.json`.

## Run it

Start the home server first (see [docs/SETUP.md](../../docs/SETUP.md)), then:

```sh
pnpm --filter @dit/web dev
```

The dev server proxies `/admin` to the home server on port 8787, so the session
cookie works on the same origin.

## Test it

```sh
pnpm test
```

The tests live in `test/` and run from the repository root with Vitest.