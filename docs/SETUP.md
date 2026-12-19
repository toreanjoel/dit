# Setup

One-time setup for running Dit on your own machine.

1. Install Node 22 and pnpm, then run `pnpm install` in the project root.
2. Copy `.env.example` to `.env` and fill in your own values. Never commit `.env`; it is git-ignored.
3. Leave `DIT_INVESTEC_MODE=mock` unless you are ready to talk to the real Investec API.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm test` | Run all tests. Nothing touches the network. |
| `pnpm lint` | Lint the code. |
| `pnpm validate` | List the mock card. No credentials needed. |
| `pnpm validate --live` | List your real cards, numbers masked. Needs `.env` with live credentials and `DIT_INVESTEC_MODE=live`. |

The full build plan is in `docs/SPEC.md`. What has been tested against the real
system is in `KNOWLEDGE.md`.