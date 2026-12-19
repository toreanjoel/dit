# apps/server

The home server: it stores your documents, compiles them into card code and
uploads to the card. It holds no timers and no record of what the card is
running — when it needs to know, it reads the card's code.

This task (7) provides storage, the admin password and the library routes.

## How to run it

1. Copy `.env.example` to `.env` and fill in the Investec values (see
   `docs/SETUP.md`).
2. `pnpm set-password` — types a password twice and writes its hash to `.env`.
3. `pnpm server` — listens on `DIT_BIND_HOST` (default `127.0.0.1`) and
   `DIT_PORT` (default `8787`).

In `live` mode the server refuses to start when it is bound to all interfaces,
when a credential is missing, or when no password hash is set.

## How to test it

`pnpm test` runs `apps/server/test/server.test.ts`: the database is created
with owner-only permissions, a saved library is read back after the file is
reopened (a restart), every save keeps its revision, an invalid library is
refused and changes nothing, and the admin routes need a session. No test
touches the network.

## Routes so far

| Method and path | What it does |
| --- | --- |
| `POST /admin/login`, `POST /admin/logout` | Starts and ends the session |
| `GET /admin/library` | The newest saved revision, or `revision: 0` when nothing is saved |
| `PUT /admin/library` | Validates and saves a new revision. Never uploads |
| `GET /v1/documents` | The custom documents and the library revision |
| `POST /v1/resolve` | Looks a Morse code up. Uploads nothing |
| `POST /v1/upload` | Compiles and uploads; answers `uploaded`, `no_default`, `unknown_document`, `stale` or `failed` |
| `GET /v1/status` | Reads the card's code and reports what it is running, cached for 10 seconds |
| `POST /v1/pair` | Exchanges a one-time code for a device id and secret. The only unsigned route |
| `POST /v1/confirm` | Spends a one-time 60-second token to complete an "open" upload |
| `GET /v1/nonce` | A fresh nonce for a client to sign with |

Every `/v1` route except `POST /v1/pair` needs four headers: `X-Dit-Device`,
`X-Dit-Timestamp`, `X-Dit-Nonce` and `X-Dit-Signature`. A repeated `requestId`
returns the stored answer and uploads nothing. `target: {"kind":"open"}` answers
`needs_confirm` with a one-time token that `POST /v1/confirm` spends. Uploads run one at a time; nothing is retried or queued.