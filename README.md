<p align="center"><img src="design/Brand/Wordmark-on-Paper.png" alt="Dit" width="280"></p>

# Dit

**A card that waits for your signal.**

Dit changes what an Investec Programmable Card allows, at runtime, from your wrist.
You write short documents that read as sentences. Tapping a document's Morse code on
a watch makes your own home server compile that sentence into card code and upload it
to the card.

> Allow purchases under R800 and only at grocery stores for the next 30 minutes.

**Status:** work in progress. Built for Investec's Q4 2026 bounty challenge,
"Make Money Move". Submission deadline: 10 January 2027.

## How it works

1. The card declines every purchase that no document allows.
2. One default document is always on the card. It covers everyday purchases with no action from you.
3. For a bigger purchase, you tap a Morse code on your watch. The watch shows the document's name and you say yes.
4. Your home server compiles that document plus the default into one program and replaces the card's code with it.
5. If the document is timed, its end time is written into the code. The card checks its own clock, so nothing has to be undone afterwards.

The watch talks to the phone, the phone reaches the server over WireGuard, and only
the server talks to Investec. Nothing is exposed to the internet, and nothing leaves the card.

## Design

![Watch screens](design/Watch/Sequence.png)

![The documents page](design/Desktop/01-Rules-Paper.png)

![A sentence and the code it becomes](design/Desktop/03-Text-and-code-Night.png)

These are early design explorations. The sentence style and some screens have changed
since; `docs/SPEC.md` describes what is being built.

## What is proven so far

`KNOWLEDGE.md` records every check run against the real Investec system. As of
19 December 2026, card code can read the clock, and a timed check ends by itself
with no new upload.

## In this repository

| Path | What it is |
| --- | --- |
| `docs/SPEC.md` | The full project spec |
| `KNOWLEDGE.md` | What was tested, what was learned |
| `design/` | The Dit identity: logo, colours, fonts, screens |
| `packages/investec/` | The Investec client: list cards, behind one `CardApi` interface, live and mock |
| `packages/schema/` | The document model: one Zod schema, shop types, the sentence renderer |
| `packages/compiler/` | The compiler: the card program template, `compile`, `evaluate`, `readCardData` |
| `apps/server/` | The home server: storage, the admin password, the library and upload routes |
| `apps/web/` | The documents page: a Vite + TypeScript app that shows the saved library |
| `scripts/sim/` | The simulator: it stands in for the phone and watch to prove the whole path |

More folders are added as the build progresses: the documents page,
the phone app and the watch app.

## Built on Tunneld

The demo runs on [Tunneld](https://tunneld.io), my own open-source gateway, which
existed before this challenge. Tunneld gives small single-board computers that would
otherwise go to waste a job: running a private subnet with secure remote access.
Dit does not need Tunneld. It also works with a plain WireGuard setup.

## Team

Torean Joel: design and development.

## Licence

MIT. See `LICENSE`. The fonts in `design/Fonts` are under the SIL Open Font License.