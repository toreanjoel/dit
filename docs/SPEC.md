# Dit — project spec

Dec 19, 2026 · @Torean Joel

## 1. Summary

Dit changes what an Investec Programmable Card allows, at runtime, from the owner’s wrist. The owner writes short documents that read as sentences, such as “Allow purchases under R800 and only at grocery stores for the next 30 minutes.” Tapping a document’s Morse code on a Wear OS watch makes a home server compile that sentence into card code and upload it to the card.

The design was frozen on 19 December 2026. It rests on five decisions:

1. **Deny by default.** The card declines any purchase that no document allows.
2. **One required default document.** It is the fallback and is part of every upload.
3. **One custom document at a time.** An upload is the chosen custom document plus the current default, compiled into one program that replaces everything on the card.
4. **Time lives on the card.** A timed document’s end time is written into the code at upload. The card checks its own clock, so the server never has to undo anything.
5. **Nothing public.** The watch talks to the phone, the phone reaches the server over WireGuard, and only the server talks to Investec. Nothing leaves the card.

The project is an entry for Investec’s Q4 2026 bounty, “Make Money Move”, on the world-to-bank route: a physical input starts a safe banking workflow. The submission deadline is Sunday 10 January 2027 at 23:59 SAST. It is also built for the author’s daily use, on his only card.

Everything lives in one public, MIT-licensed repository with two halves:

- **Server:** a Node and TypeScript service with a POST API, a document compiler, an Investec client and a documents page. It is built first.
- **Client:** an Android phone app and a Wear OS watch app.

### Goals

- The card can only do what the document on it allows, so a stolen or skimmed card is worth little.
- Everyday purchases need no action at all, because the default covers them.
- A bigger purchase is set up ahead of time with a few taps on the wrist, and needs nothing at the till.
- Once an upload succeeds, the card works with the server, phone and watch all switched off.
- A document reads as what it does, and the sentence is what compiles to code.
- Another builder can run the whole system without the author’s hardware.

### Not in version 1

- Moving money, paying beneficiaries or reading balances and transactions.
- Any “then” clause or side effect. Card code sends nothing anywhere.
- Server timers, scheduled re-uploads or queued requests.
- Counting purchases inside a window. A timed document allows every purchase that fits until it ends.
- A country condition. Conditions are amount and type of shop.
- A decline-everything mode. Blocking the card is done in the Investec app.
- Editing documents on the phone or watch. Documents are written on the documents page.
- A hosted service. Each person runs their own server and keeps their own credentials.

### Terms

| Term | Meaning |
| --- | --- |
| Document | A named sentence that says what the card allows |
| Default | The one required document. It is included in every upload and is what the card falls back to. |
| Custom document | A preset written ahead of time. At most one is on the card, on top of the default. |
| Timed | A custom document that ends with “for the next N minutes” |
| Upload | Compile one custom document plus the current default into a program and replace the card’s code with it |
| Upload default | An upload with no custom document. This is how the card is returned to its default. |
| Remove code | Upload a program that allows everything, so the card behaves as it did before Dit |
| Code | The Morse sequence linked to a document, such as `.-` for Groceries |
| Out of date | The default inside the card’s program differs from the default now saved on the server |

## 2. Bounty alignment

Every requirement on the [challenge page](https://investec.gitbook.io/programmable-banking-community-wiki/get-building/build-events/q4-2026-bounty-challenge-or-make-money-move) maps to a named part of this project. The tables below are the checklist the repository is built against.

### The answer to “Investec already has card limits. Why this?”

Dit is not a set of fixed limits. The card’s behaviour changes at runtime, from a watch, over a private tunnel, with a fallback always underneath and nothing exposed to the internet. Most card projects write code once and react after a purchase. Dit rewrites what the card does before the owner spends.

### Core requirements

| Investec requires | How Dit meets it | Where |
| --- | --- | --- |
| Use the Investec API, a Programmable Card, or both | Generates card code from documents, uploads it with the card API, reads it back, simulates purchases | `packages/investec`, `packages/compiler` |
| A physical input, output or both | Morse taps on a watch (input); a buzz and a countdown on the wrist (output) | `android/wear` |
| Solve a clear problem or create a useful experience | A card that waits for its owner’s signal, and still works unattended for everyday purchases | README |
| A working prototype or hardware simulation | Real watch, phone, server and card; plus a simulator that sends codes without a watch | whole repo, `scripts/sim` |
| Protect credentials and personal data | Bank credentials only on the server; signed requests; nothing leaves the card; masked demo data | section 12, `SECURITY.md` |
| Public GitHub repository under the MIT License | One repo, `LICENSE` at the root | repo root |
| Setup instructions another builder can follow | Three setup paths: local only, a WireGuard hub on a VM, Tunneld | `docs/SETUP.md`, `docs/NETWORK.md` |
| More than a web or mobile dashboard | The trigger is a wearable input, and the result is a change in how a physical card behaves at a till | section 3 |

### Safety rule

Investec’s rule: a physical input must not complete a high-risk or irreversible financial action without clear user review and approval. The page also expects the user to see what will happen first, a cancel or stop option where practical, handling of lost connectivity, duplicate events and device restarts, and a safe default state.

| Expectation | Dit’s answer |
| --- | --- |
| No high-risk or irreversible action from a physical input | The watch never moves money. It can only choose which pre-written document is on the card. Every upload can be replaced by another. |
| User sees what will happen first | The watch sends the code, the server answers with the document’s name and duration, and nothing is uploaded until the owner says yes. |
| Clear approval | Documents are written and reviewed on the documents page, with the generated code and sample purchases beside them. The watch can only pick one of them. |
| Cancel or stop | Swipe away on the confirm screen cancels. “Upload default” returns the card to its fallback at any time. |
| Lost connectivity | An upload either completes and is verified, or the card keeps its previous program. Nothing is queued or retried later. |
| Duplicate events | Every request carries a request id and a nonce; a repeat returns the first answer and uploads nothing. |
| Device restarts | There is nothing to recover. The server keeps no timers, and the end time is inside the card code. |
| Safe state is the default | Card code declines anything not allowed. When a timed document ends, only the default answers. |
| The one fully open action | “Remove code” allows everything, so it needs a second, deliberate confirm and is never a single tap. |

### Submission items

| Required item | File or artefact |
| --- | --- |
| README: problem, user, solution, how it works, team and contributions | `README.md` |
| Source code, firmware and configuration examples, no secrets | repo, `.env.example` |
| Demo video, three minutes or less, openable by judges | link in `README.md`, script in `docs/DEMO.md` |
| Architecture diagram: device, Investec connection, services, data flow | `docs/ARCHITECTURE.md`, `docs/images/architecture.svg` |
| Parts list: hardware, quantity, estimated cost in rand | `docs/PARTS.md` |
| Build files or simulator links, where relevant | `scripts/sim`, design files in `design/` |
| Setup guide | `docs/SETUP.md`, `docs/NETWORK.md` |
| Security and privacy note | `SECURITY.md` |
| Knowledge notes | `KNOWLEDGE.md` |
| MIT License file | `LICENSE` |
| At least one photo, render or screenshot of the physical experience | `docs/images/` |
| Credits for third-party work and a statement of what existed before | `CREDITS.md` |
| Submission form | filled once at the end (section 14) |

### Judging criteria

| Area | Weight | What Dit shows |
| --- | --- | --- |
| Real-world value | 25% | A card the author uses every day: a default for small purchases, presets for bigger ones |
| Programmable Banking integration | 25% | Card code generated from a sentence, uploaded, verified by read-back, tested by simulation; time checked on the card itself |
| Technical execution | 15% | One typed schema for every part; a server with no timers or stored card state; tests that run the generated code |
| Creativity | 15% | Morse on the wrist as a tapped PIN; a sentence that is the program |
| Security, privacy and safety | 10% | Deny by default, a private tunnel, nothing public, nothing leaving the card, confirm before upload |
| Documentation and demo | 10% | Three setup paths, a diagram, and a video of one real card declined, then approved after a wrist tap |

## 3. How it works

The server is the only part that talks to Investec, and every client reaches it over a private WireGuard network. Clients send a Morse code or a document id, never card code. The server compiles the chosen custom document and the current default into one JavaScript program and replaces the card’s code with it.

```text
Watch (Wear OS)  --Bluetooth-->  Phone (Android)        Documents page (browser)
                                      |  signed requests        |  admin session
                                      v                         v
        +---------------- Private network: WireGuard only -----------------+
        |  Enrolled VPS (the door)  -->  Tunneld gateway (NanoPi R3S)      |
        |  (or a WireGuard hub on a VM, set up by the repo scripts)        |
        +------------------------------------------------------------------+
                                      |  plain HTTP on the home subnet, every request signed
                                      v
        +---------------- Home server (Mac mini) --------------------------+
        |  API (signature, time, nonce)  ->  Documents  ->  Compiler and   |
        |  the only place bank credentials live              publisher     |
        +------------------------------------------------------------------+
                                      |  HTTPS with an access token
                                      v
                          Investec card API  -->  Programmable card
```

Read it top to bottom: a request starts on the watch, phone or documents page, crosses the WireGuard network, is checked and compiled on the home server, and reaches the card only as uploaded code.

### What is on the card at any moment

The card always runs exactly one program, and every upload replaces it whole. A program is one of two kinds:

- **A documents program:** the default, plus at most one custom document, plus that document’s end time if it is timed.
- **The open program:** allows everything. It exists only for “Remove code”.

Inside a documents program every clause is an allow, so order does not matter. A purchase is approved if any clause of the default fits it, or if the custom document is still live and any of its clauses fits. If nothing fits, the purchase is declined.

A custom document is additive. It can open the card further than the default, never tighten it.

### Flow A: upload a preset from the watch

The owner does this ahead of the purchase, for example on walking into the shop.

1. The owner opens the watch app and taps a code, for example `.-`.
2. The watch sends the code to the phone over Bluetooth. The phone signs it and asks the server what the code means.
3. The server answers with the document’s name and duration: “Groceries, 30 minutes”. The watch shows this and waits.
4. The owner taps Yes. The request goes to the server the same way.
5. The server compiles Groceries plus the current default. Because Groceries is timed, it writes the end time, now plus 30 minutes, into the code.
6. The server saves the code to the card, publishes it, reads the published code back and compares it with what it sent.
7. The server answers “uploaded, until 14:32”. The watch buzzes and shows a countdown.
8. The owner pays at any point before 14:32. The server, phone and watch can all be off by then.

If step 6 fails, the card keeps its previous program and the watch says so, while the owner still has time to try again or pay within the default.

### Flow B: a timed document ends

1. At the end time, the card code stops applying the custom document, because the end time is in the code. Only the default answers from then on.
2. Nothing is uploaded. The server does nothing and does not need to be running.
3. The watch, which remembered the end time, shows “Groceries ended. Card is on default.” with two choices: “Keep default” and “Remove code”.
4. If the owner ignores the prompt, nothing happens and the default stays.

### Flow C: upload the default

1. The owner taps the default’s code, or “Upload default” on the phone or documents page, and confirms.
2. The server compiles the default alone and uploads it.
3. The card is back on its fallback immediately, whatever was on it before.

### Flow D: remove code

1. The owner chooses “Remove code” at the end-of-timer prompt, on the phone or on the documents page.
2. The server answers “needs confirm”. The device shows “The card will allow everything” and asks for a deliberate second confirm, a two-second hold on the watch.
3. The server uploads the open program. The card behaves as it did before Dit until the next upload.

### Flow E: the default is edited

1. The owner changes the default on the documents page and saves it. The card does not change.
2. The server compares the default inside the card’s program with the saved default and reports “Card is out of date”.
3. One tap on “Re-upload” uploads the same thing that is on the card now, with the new default: the same custom document and its original end time if it is still live, otherwise the default alone.

### Flow F: first run

1. With no default saved, the server refuses every upload and answers “no default”.
2. The documents page opens on a guided setup that writes the default sentence with the owner.
3. Saving the default offers “Upload default now”.

### An ordinary day

- **Morning coffee, a taxi.** Covered by the default. The owner does nothing.
- **Groceries, R600.** Above the default, so walking in the owner taps `.-`, confirms, and has 30 minutes. Nothing to do afterwards.
- **Home server offline.** Everything the default allows still works, and so does a preset that was already uploaded. New presets cannot be uploaded until the server is back.

### Who can start what

| Action | Watch | Phone | Documents page | Confirm |
| --- | --- | --- | --- | --- |
| Upload a custom document | Morse code | Tap the document | “Upload” on the document | Name and duration, one Yes |
| Upload default | Its Morse code | Button | Button | One Yes |
| Remove code | End-of-timer prompt | Menu | Menu | Two steps |
| Re-upload when out of date | Not available | Banner | Banner | One Yes |
| Write or edit documents | Not available | Not available | The document | Save, then upload separately |

## 4. Repository structure

One repository named `dit` holds the server, the documents page, both Android apps, the scripts and every document Investec asks for. The TypeScript side is a pnpm workspace; the Android side is one Gradle project.

```text
dit/
  README.md                 problem, user, solution, how it works, team, video link
  LICENSE                   MIT
  SECURITY.md               security and privacy note
  KNOWLEDGE.md              what worked, what failed, advice for the next builder
  CREDITS.md                third-party work, fonts, prior work (Tunneld)
  .env.example              every variable the server reads, with fake values
  package.json              workspace root, scripts: dev, build, test, lint, sim
  pnpm-workspace.yaml
  .github/workflows/ci.yml  lint, typecheck, tests, secret scan

  packages/
    schema/                 Zod schemas and inferred types: documents, card data, API messages
    compiler/               documents -> card code (pure function), template, tests
    investec/               Investec card API client: live and mock implementations

  apps/
    server/                 HTTP API, uploads, status, storage, audit log
    web/                    the documents page (served by the server in production)

  android/
    settings.gradle.kts
    shared/                 Kotlin module: message types, Morse timing, signing
    phone/                  Android phone app
    wear/                   Wear OS app

  scripts/
    sim/                    send a code or document id to the server as if from a device
    validate/               first checks against the real card API (section 13)
    wireguard/              setup-hub.sh, setup-home.sh, add-phone.sh, remove-peer.sh, status.sh

  design/                   Dit identity: tokens.json, exported screens, logo
  testdata/                 signing test vectors shared by TypeScript and Kotlin
  docs/
    SPEC.md                 this spec, exported as Markdown
    SETUP.md                three setup paths, step by step
    NETWORK.md              the WireGuard hub path and the Tunneld path
    ARCHITECTURE.md         diagram and data flow
    PARTS.md                hardware, quantity, estimated cost in rand
    DEMO.md                 video script and shot list
    API.md                  server endpoints and message formats
    images/                 architecture.svg, photos, screenshots
```

### Packages and what each owns

| Package | Owns | Depends on | Must not contain |
| --- | --- | --- | --- |
| `packages/schema` | Document, library, card data and API message schemas; shop types; Morse validation; the sentence renderer | zod | Network or file access |
| `packages/compiler` | `compile()` returning card code and a hash; the code template; `evaluate()` for local simulation; `readCardData()` for parsing code read back from the card | schema | Network access, credentials |
| `packages/investec` | Token handling, list cards, save, publish, read published code, simulate; a mock with the same interface | schema | Document logic |
| `apps/server` | Endpoints, request verification, the upload pipeline, status, storage, audit log, serving the web build | schema, compiler, investec | Card code written by hand, timers |
| `apps/web` | The documents page, guided default setup, code preview, sample purchases, upload and confirm flows | schema, compiler | Bank credentials, device secrets |
| `android/shared` | Kotlin copies of the message types, Morse timing constants and request signing | kotlinx.serialization | UI |
| `android/phone` | Relay service, document list, pairing, server setting | shared | Bank credentials |
| `android/wear` | Morse input, confirm, live and ended screens, haptics | shared | Network calls to the server, any secret, any stored document |

### Default libraries

These are starting choices, open to change. The spec depends on their roles, not on the specific library.

| Role | Default | Notes |
| --- | --- | --- |
| Language and runtime | TypeScript on Node 22 | Card code is JavaScript, so compiled output runs locally in tests |
| Workspace | pnpm workspaces | One install, one test command |
| Schema | Zod | Types are inferred from the schema, never written twice |
| HTTP server | Fastify | Hono is an equal alternative |
| Storage | SQLite through better-sqlite3 | One file in `DIT_DATA_DIR`: library, devices, nonces, request ids, audit log |
| Web UI | Vite with React | The document editor is custom; no component library |
| Tests | Vitest | Compiler snapshot tests and upload pipeline tests |
| Android | Kotlin, Jetpack Compose and Compose for Wear OS | Wearable Data Layer for watch-to-phone messages |
| Android HTTP | OkHttp with kotlinx.serialization |  |
| Investec tooling | Own thin client; the community `ipb` CLI and `investec-api` package are references | Listed in `CREDITS.md` if used |

### Notes for a coding agent

The build will be done with a local model, so the work is cut into small tasks that each fit in one session (section 15). Three rules keep those sessions on track:

- The schema in section 5 and the card program in section 6 are given in full. Copy them; do not redesign them.
- Each task names the files it creates and a test that proves it is done. A task is finished only when that test passes.
- A task never needs anything from a later task. The server runs in mock mode until the Investec client is real.

## 5. Document model

A document is a name, a sentence and an optional Morse code, and the sentence is the whole definition of what the card will allow. One Zod schema in `packages/schema` defines documents, and every other part infers its types from it.

### The sentence

A document starts as the shortest true sentence and grows only when the owner adds to it. Nothing is shown for parts that are not there.

```text
Allow purchases under R800.
Allow purchases under R800 and only at grocery stores.
Allow purchases under R800 and only at grocery stores for the next 30 minutes.
Allow purchases under R800 and only at grocery stores, or under R100 anywhere.
Allow nothing.
```

| Word | Adds | In the code |
| --- | --- | --- |
| `and` | One more condition on the same clause | One more field on the same clause object |
| `or` | A new clause | One more clause object in the list |
| `for` | A time limit on the whole custom document | An end time on the custom block |

Every clause is an allow. A purchase that fits any clause is approved, so the order of clauses never matters.

### Conditions

| Condition | Sentence form | Checks |
| --- | --- | --- |
| Amount, exclusive | “under R800” | Amount in cents is less than 80000 |
| Amount, inclusive | “up to R800” | Amount in cents is at most 80000 |
| Type of shop | “only at grocery stores” | The merchant category code is in that shop type’s list |

A clause holds one or two conditions: at most one amount and at most one shop type. To allow two shop types, write two clauses joined by “or”. More condition types are added only after check V1 shows what card code can see (section 13).

### Rendering rules

The sentence is generated from the data by one function, `renderSentence(document)`, in `packages/schema`. The documents page, the phone and the tests all use it.

- Start with “Allow purchases “. A default with no clauses renders as “Allow nothing.”
- Inside a clause, the amount comes first, then the shop type, joined by “ and “.
- Clauses are joined by “, or “.
- When a document has more than one clause, a clause with no shop type ends with “anywhere”.
- A timed custom document ends with “ for the next N minutes”.
- Money is written as “R800”, or “R59.50” when the cents are not zero.
- The sentence ends with a full stop.

### Schema

```ts
import { z } from "zod";

// Stored as ASCII: "." is a dot, "-" is a dash. Shown as · and –.
export const Morse = z.string().regex(/^[.-]{1,5}$/);

// Money is integer ZAR cents. Never floats.
export const Cents = z.number().int().min(1).max(10_000_000);

export const MAX_MINUTES = 240;

export const ShopType = z.enum([
  "groceries", "restaurants", "fuel", "transport", "pharmacy",
]);

export const Condition = z.discriminatedUnion("type", [
  z.object({ type: z.literal("amount"), op: z.enum(["under", "up_to"]), cents: Cents }),
  z.object({ type: z.literal("shop"), shop: ShopType }),
]);

// Conditions in one clause are joined by "and".
export const Clause = z.object({
  conditions: z.array(Condition).min(1).max(2),
});

const DocumentBase = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  name: z.string().min(1).max(24),
  code: Morse.optional(),
});

// Clauses are joined by "or". An empty list means "Allow nothing."
export const DefaultDocument = DocumentBase.extend({
  kind: z.literal("default"),
  clauses: z.array(Clause).max(8),
});

export const CustomDocument = DocumentBase.extend({
  kind: z.literal("custom"),
  clauses: z.array(Clause).min(1).max(8),
  minutes: z.number().int().min(1).max(MAX_MINUTES).optional(), // "for the next N minutes"
});

export const Library = z.object({
  version: z.literal(1),
  revision: z.number().int().min(0),      // goes up by one on every save
  default: DefaultDocument.nullable(),    // null until the guided setup is done
  customs: z.array(CustomDocument).max(32),
});
```

### Checks across the library

These run in a `superRefine` on `Library`, so an invalid library can never be saved or compiled.

- A clause has at most one amount condition and at most one shop condition.
- Document ids are unique, and `default` is reserved for the default document.
- Morse codes are unique across the default and all custom documents.
- Only custom documents can have `minutes`.

### Shop types

Each shop type is a named list of merchant category codes in `packages/schema/shops.ts`, with the words used in the sentence. These are starting lists, to be checked against Investec’s merchant reference data.

| Shop type | In the sentence | Merchant category codes |
| --- | --- | --- |
| groceries | grocery stores | 5411, 5422, 5441, 5451, 5462, 5499 |
| restaurants | restaurants | 5812, 5813, 5814 |
| fuel | fuel stations | 5541, 5542 |
| transport | transport | 4111, 4112, 4121, 4131 |
| pharmacy | pharmacies | 5912 |

### Morse codes

- A code is 1 to 5 symbols, which covers every letter and digit.
- A code ends on a pause, so one code may be the start of another: `.` and `.-` can both exist.
- A code is optional. A document without one can still be uploaded from the phone and the documents page.
- The codes are known only to the server and the owner. The watch stores none of them.

### Example library

The amounts are examples; the owner sets their own.

```json
{
  "version": 1,
  "revision": 7,
  "default": {
    "id": "default", "name": "Default", "kind": "default", "code": "---",
    "clauses": [
      { "conditions": [ { "type": "amount", "op": "under", "cents": 30000 } ] }
    ]
  },
  "customs": [
    {
      "id": "groceries", "name": "Groceries", "kind": "custom", "code": ".-", "minutes": 30,
      "clauses": [
        { "conditions": [
          { "type": "amount", "op": "under", "cents": 80000 },
          { "type": "shop", "shop": "groceries" } ] }
      ]
    },
    {
      "id": "errands", "name": "Errands", "kind": "custom", "code": ".", "minutes": 60,
      "clauses": [
        { "conditions": [
          { "type": "amount", "op": "under", "cents": 80000 },
          { "type": "shop", "shop": "groceries" } ] },
        { "conditions": [
          { "type": "amount", "op": "under", "cents": 40000 },
          { "type": "shop", "shop": "pharmacy" } ] }
      ]
    }
  ]
}
```

Those three documents render as:

```text
Default    Allow purchases under R300.
Groceries  Allow purchases under R800 and only at grocery stores for the next 30 minutes.
Errands    Allow purchases under R800 and only at grocery stores, or under R400 and only at pharmacies for the next 60 minutes.
```

## 6. Compiler and card code

The compiler is a pure function that turns the library and an upload target into one JavaScript program for the card. The program's logic is fixed text. Only one line of data changes between uploads, and it is written with `JSON.stringify` from schema-checked values, so no text from a user or a device is ever placed in the program as code.

### Interface

```ts
// packages/compiler
export type UploadTarget =
  | { kind: "default" }
  | { kind: "custom"; id: string; expiresAt?: number }  // expiresAt is passed only on a re-upload
  | { kind: "open" };

export function compile(
  library: Library,
  target: UploadTarget,
  now: number,                       // epoch ms, passed in so output is deterministic
): { code: string; hash: string; data: CardData };

// Runs compiled code locally (node:vm) against a sample purchase.
export function evaluate(code: string, purchase: SamplePurchase, now: number): boolean;

// Parses the DIT line out of code read back from the card. Null if the code is not Dit's.
export function readCardData(code: string): CardData | null;
```

The same inputs always produce byte-identical code. `hash` is the SHA-256 of the code and is what the read-back check compares.

### Card data

This is the shape of the one data line, defined in `packages/schema`.

```ts
export const CardClause = z.object({
  limit: z.number().int().nullable(),          // approve when cents < limit; null = no amount check
  mcc: z.array(z.number().int()).nullable(),   // approve when the code is in the list; null = any shop
});

export const CardData = z.object({
  v: z.literal(1),
  mode: z.enum(["documents", "open"]),
  uploadedAt: z.number().int(),                // epoch ms
  default: z.array(CardClause),
  custom: z.object({
    id: z.string(),
    clauses: z.array(CardClause).min(1),
    expiresAt: z.number().int().nullable(),    // epoch ms; null = not timed
  }).nullable(),
});
```

### Compile rules

| Input | Output |
| --- | --- |
| Target `default` | `mode: "documents"`, the default's clauses, `custom: null` |
| Target `custom` | `mode: "documents"`, the default's clauses, and the custom document's clauses |
| A custom document with `minutes` | `expiresAt = now + minutes * 60000`, unless the target carries its own `expiresAt` |
| A custom document without `minutes` | `expiresAt: null` |
| Target `open` | `mode: "open"`, `default: []`, `custom: null` |
| "under R800" | `limit: 80000` |
| "up to R800" | `limit: 80001` |
| No amount condition | `limit: null` |
| "only at grocery stores" | `mcc` is that shop type's list |
| No shop condition | `mcc: null` |

`compile` throws if the library has no default, whatever the target.

### The card program

This is the complete template in `packages/compiler/template.js`. The `DIT` line shown is the output for uploading Groceries from the example library at 14:02, which gives an end time of 14:32.

```js
// dit v1
const DIT = {"v":1,"mode":"documents","uploadedAt":1797681720000,"default":[{"limit":30000,"mcc":null}],"custom":{"id":"groceries","clauses":[{"limit":80000,"mcc":[5411,5422,5441,5451,5462,5499]}],"expiresAt":1797683520000}};

// The only place that knows Investec's field names. Confirmed by check V1: both arrive as strings.
const read = (authorization) => ({
  cents: Number(authorization.centsAmount),
  mcc: Number(authorization.merchant.category.code),
});

const fits = (clause, tx) =>
  (clause.limit === null || tx.cents < clause.limit) &&
  (clause.mcc === null || clause.mcc.includes(tx.mcc));

const decide = (authorization, now) => {
  if (DIT.mode === "open") return true;
  const tx = read(authorization);
  if (!Number.isFinite(tx.cents) || tx.cents <= 0) return false;
  if (DIT.default.some((clause) => fits(clause, tx))) return true;
  const custom = DIT.custom;
  if (custom === null) return false;
  if (custom.expiresAt !== null && now >= custom.expiresAt) return false;
  return custom.clauses.some((clause) => fits(clause, tx));
};

const beforeTransaction = async (authorization) => {
  try {
    return decide(authorization, Date.now());
  } catch (error) {
    return false; // any surprise declines
  }
};

const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};
```

### What card code receives

Check V1, run in Investec’s simulator on 19 December 2026, returned this `authorization` object. The account number and card id are masked here.

```json
{
  "accountNumber": "***********",
  "dateTime": "2026-12-19T12:47:15.030Z",
  "centsAmount": "10000",
  "currencyCode": "zar",
  "type": "card",
  "reference": "simulation",
  "card": { "id": "*******" },
  "merchant": {
    "category": { "code": "5462", "key": "bakeries", "name": "Bakeries" },
    "name": "The Coders Bakery",
    "city": "Cape Town",
    "country": { "code": "ZA", "alpha3": "ZAF", "name": "South Africa" }
  }
}
```

- `centsAmount` and `merchant.category.code` are strings, so `read()` converts both with `Number()`.
- `Date.now()` works in card code and returns UTC milliseconds. In the same run it was about 1.6 seconds after the purchase’s own `dateTime`.
- Nothing in the object says whether a purchase was online or in person.
- The simulator’s result field, `authorizationApproved`, reports the decision in the full simulation output. It was null in the single-execution view, so simulator tests also log the decision. A timed check ended by itself in the simulator on 19 December 2026: the same code approved a purchase one minute before its end time and declined one 53 seconds after it, with no upload in between.

### Rules the program must keep

- **One data line.** The program has exactly one line that starts with ` const DIT =  ` and ends with `;`. `readCardData` finds that line and parses the JSON between. Everything else in the file never changes.
- **Declines by default.** A purchase is approved only by an explicit match. An error declines.
- **Time is checked on the card.** The server writes a fixed end time. The card compares it with `Date.now()` on every purchase. The card code has no memory between purchases, so "30 minutes from now" is always worked out by the server at upload.
- **Nothing leaves the card.** The after hooks are empty. The program makes no network calls and uses no environment variables.
- **Short-running.** Investec's guide says `beforeTransaction` has limited execution time. The program loops over at most 16 clauses.
- **One mapping point.** Investec's field names appear only in `read()`. The community guide confirms `centsAmount`, and check V1 confirmed the path to the merchant category code on 19 December 2026.

### Upload sequence

The server uploads through `packages/investec`, in this order, against `https://openapi.investec.com`:

| Step | Call | Purpose |
| --- | --- | --- |
| 1 | `POST /identity/v2/oauth2/token` | Get an access token (client credentials); cached until it expires |
| 2 | `POST /za/v1/cards/{cardKey}/code` with `{ "code": "..." }` | Save the code; the response carries a `codeId` |
| 3 | `POST /za/v1/cards/{cardKey}/publish` with `{ "codeid": "...", "code": "" }` | Make the saved code live |
| 4 | `GET /za/v1/cards/{cardKey}/publishedcode` | Read back what is live and compare its hash with what was sent |

Other calls the client wraps: `GET /za/v1/cards` to find the card key once during setup, and `POST /za/v1/cards/{cardKey}/code/execute` to simulate a purchase against code without publishing it.

### Compiler tests

- Snapshot of the compiled code for each target against the example library.
- A table of sample purchases with the expected result for each target, run through `evaluate()`.
- Expiry: the same purchase is approved one millisecond before `expiresAt` and declined at `expiresAt`, while a purchase the default allows is approved at both times.
- The open program approves everything.
- An empty default with no custom document declines everything.
- Malformed input to the card code (missing merchant, non-numeric amount) declines.
- `readCardData(compile(...).code)` returns the same data that `compile` returned, and returns null for code that is not Dit's.
- Property test: for random valid libraries, the compiled code and a direct TypeScript evaluation of the documents agree on random purchases.

## 7. Server

The server in `apps/server` stores the documents, compiles them, uploads to the card and confirms the upload. It keeps no timers and no record of what the card is running: when it needs to know, it reads the card’s code and works it out. It is the first thing built.

### The three rules

1. **No default, no uploads.** Until a default is saved, every upload is refused with `no_default`.
2. **Upload default** is an upload with no custom document.
3. **Upload custom** is always that document plus the current default, and it replaces everything on the card.

### Device API

All device endpoints take and return JSON, and every request is signed (see Request signing). Message schemas live in `packages/schema` and are documented in `docs/API.md`.

| Method and path | Body | What it does |
| --- | --- | --- |
| `POST /v1/pair` | `pairingCode`, `deviceName` | Exchanges a one-time code from the documents page for a device id and secret. The only unsigned endpoint. |
| `POST /v1/resolve` | `code` | Looks a Morse code up. Answers with the document’s id, kind, name and minutes, or with no match. Uploads nothing. |
| `GET /v1/documents` | none | Lists documents for the phone: id, kind, name, code, minutes, and the library revision. |
| `POST /v1/upload` | `requestId`, `revision`, `target` | Compiles and uploads. `target` is `{ "kind": "default" }`, `{ "kind": "custom", "id": "..." }`, `{ "kind": "current" }` or `{ "kind": "open" }`. |
| `POST /v1/confirm` | `requestId`, `confirmToken` | Completes a “Remove code” upload. Tokens last 60 seconds and work once. |
| `GET /v1/status` | none | Reads the card’s code and reports what it is running. |

`target.kind: "current"` is the re-upload used when the card is out of date. The server reads the card, and uploads the same custom document with its original end time if it is still live, otherwise the default alone.

Every upload answers with the same shape:

```json
{
  "result": "uploaded",
  "status": {
    "program": "custom",
    "custom": { "id": "groceries", "name": "Groceries", "expiresAt": 1797683520000 },
    "defaultCurrent": true,
    "revision": 7,
    "checkedAt": 1797681724000
  }
}
```

| `result` | Meaning | Device shows |
| --- | --- | --- |
| `uploaded` | The program is on the card and the read-back matched | “Uploaded”, and a countdown if timed |
| `needs_confirm` | Only for target `open`. Nothing uploaded yet; carries `confirm.token` | “The card will allow everything” and a deliberate confirm |
| `no_default` | No default is saved | “Set a default on the documents page first” |
| `stale` | The library changed since the device looked the document up | Looks it up again and shows the confirm again |
| `unknown_document` | No document has that id | “That document no longer exists” |
| `failed` | The upload did not complete; carries `error.code` and the card’s real status | “Upload failed” and what the card is running |

`revision` exists so the name the owner confirmed is the document that gets uploaded.

### Status

`GET /v1/status` reads the published code from Investec and passes it to `readCardData` (section 6). Nothing about the card is stored on the server.

| `program` | When |
| --- | --- |
| `default` | A documents program with no custom document, or one whose end time has passed |
| `custom` | A documents program whose custom document is untimed or not yet ended |
| `open` | The open program |
| `foreign` | Code that Dit did not write, or no code |

`defaultCurrent` is true when the default clauses inside the card’s program equal the compiled clauses of the saved default. When it is false, the card is out of date. Status results are cached for 10 seconds so the apps can ask freely.

### Admin API

The documents page uses these under `/admin`, behind a password session. They are reachable only on the private network.

| Method and path | What it does |
| --- | --- |
| `POST /admin/login`, `POST /admin/logout` | Starts and ends the session |
| `GET /admin/library`, `PUT /admin/library` | Reads and saves the library. Saving validates and bumps the revision. It never uploads. |
| `POST /admin/preview` | Compiles a draft document with the draft default, without saving; returns the code, the sentence and the result for each sample purchase |
| `POST /admin/simulate` | Runs one sample purchase through Investec’s simulation endpoint against a draft |
| `POST /admin/pairing-codes` | Creates a one-time pairing code, valid for 5 minutes, shown as text and QR |
| `GET /admin/devices`, `DELETE /admin/devices/{id}` | Lists and revokes paired devices |
| `GET /admin/audit` | Returns the audit log, newest first |
| Upload, confirm and status | The same handlers as the device API, under the admin session |

### Request signing

Each paired device holds a random 32-byte secret. Every request carries four headers:

```text
X-Dit-Device:     device id
X-Dit-Timestamp:  epoch milliseconds
X-Dit-Nonce:      16 random bytes, base64url
X-Dit-Signature:  base64url( HMAC-SHA256( secret,
                    METHOD \n PATH \n TIMESTAMP \n NONCE \n SHA256-hex(body) ) )
```

The server accepts a request only if all of these hold:

- The device exists and is not revoked.
- The timestamp is within 60 seconds of server time.
- The nonce has not been seen in the last 5 minutes.
- The signature matches, compared in constant time.

Separately, `requestId` makes uploads idempotent. A repeated `requestId` returns the stored answer from the first time and uploads nothing.

### Upload pipeline

Uploads run one at a time. Each one does the following:

1. Check that a default exists and that `revision` matches the library.
2. Compile the program for the target. For a timed document, the end time is the server’s clock plus the document’s minutes.
3. Run the sample purchases through `evaluate()` and stop if any result differs from a direct evaluation of the documents.
4. Save the code, publish it, read it back and compare hashes.
5. Write an audit row and answer `uploaded` with the status.

If step 4 fails, the server reads the card once more and answers `failed` with the card’s real status. It does not retry and does not queue. The owner decides what to do next.

### What the server does not do

- It has no timers. A timed document ends on the card by itself.
- It has no start-up recovery. After a restart or a power cut it is ready as soon as it is running.
- It does not track purchases or read transactions.
- It does not accept anything from the internet or from Investec. All traffic is outbound to Investec or inbound from the private network.

### Storage

One SQLite file in `DIT_DATA_DIR`, created with owner-only permissions.

| Table | Holds |
| --- | --- |
| `library` | Each saved revision of the library, as JSON, with its time |
| `devices` | Device id, name, secret, paired time, revoked time |
| `pairing_codes` | One-time codes and their expiry |
| `nonces` | Seen nonces, pruned after 5 minutes |
| `requests` | Request ids and their stored answers, pruned after 24 hours |
| `audit` | Time, actor (device or admin), target, result, code hash |

### Configuration

All configuration is environment variables, listed with fake values in `.env.example`.

| Variable | Purpose |
| --- | --- |
| `INVESTEC_CLIENT_ID`, `INVESTEC_CLIENT_SECRET`, `INVESTEC_API_KEY` | Investec API credentials |
| `INVESTEC_CARD_KEY` | The card to control |
| `INVESTEC_BASE_URL` | Defaults to `https://openapi.investec.com` |
| `DIT_INVESTEC_MODE` | `mock` (default) or `live` |
| `DIT_BIND_HOST`, `DIT_PORT` | Where the server listens. Defaults to `127.0.0.1` and `8787`. |
| `DIT_DATA_DIR` | Where the SQLite file lives |
| `DIT_ADMIN_PASSWORD_HASH` | Hash of the documents page password, created by `pnpm run set-password` |

The server refuses to start in `live` mode if it is bound to all interfaces, if any credential is missing, or if the data directory is readable by other users.

### Mock mode

With `DIT_INVESTEC_MODE=mock` the Investec client is replaced by one that stores “published” code in the data directory and answers simulations with `evaluate()`. The whole system, including both apps, runs without a card or credentials. This is the default so a fresh clone is safe to start.

## 8. Documents page

The documents page in `apps/web` is where every document is written: a full-screen page of sentences, where each sentence reads as what the card will do and is exactly what gets compiled. It follows the Dit identity in `design/`, and it is the only place documents are created or edited.

### Layout

- One centred column, about 640 px wide, on the paper or night background. No sidebars, cards or toolbars.
- The default comes first, under a small “Default” label. Custom documents follow, each as its name, its Morse code and its sentence.
- One quiet status line at the bottom says what the card is running, for example “Card: Groceries until 14:32, then default”.
- Fonts and colours come from `design/tokens.json`: Fraunces for prose, DM Mono for values and code, one accent colour per value type.

### Writing a sentence

A new document is the shortest sentence, “Allow purchases under R\_\_\_.”, with the amount selected. Nothing else is on screen. The sentence grows only when the owner adds a word.

| The owner types, at the end of the sentence | What appears |
| --- | --- |
| `and` | “ and only at \_\_\_” with a shop type to pick. Offered only when the last clause has no shop type yet. |
| `or` | “, or under R\_\_\_” as a new clause |
| `for` | “ for the next \_\_\_ minutes”. Custom documents only, once per document. |
| Backspace on an added part | That part is removed and the sentence closes up |

The three words are also offered as a faint hint after the full stop when the cursor is at the end, so they can be found without a manual. Parts that have not been added are never shown as empty fields.

### Values

Each value in a sentence is a token with a type from the schema. The type decides its colour and how it is edited.

| Type | Example | Editing |
| --- | --- | --- |
| Money | R800 | Type a number in place; the R stays fixed; stored as cents |
| Comparison | under, up to | Click to switch between the two |
| Shop type | grocery stores | A short list directly under the word, from the schema |
| Duration | 30 minutes | Type a number from 1 to 240 in place |
| Morse code | `.-`, shown as dot and dash | Type `.` and `-`; the matching letter is shown beside it |
| Name | Groceries | Type in place |

- Hovering a token underlines it in its type colour.
- Tab and Shift+Tab move between tokens. Enter confirms. Escape cancels.
- An invalid value turns the error colour, with the reason in small grey text at the end of the line, for example “Enter at least 1 minute.” or “Code already used by Errands.” The messages come from the schema’s validation.

### Guided default setup

With no default saved, the page shows only the setup, because nothing can be uploaded without a default.

1. The page asks: “What should your card always allow, with nothing from you?”
2. It offers two starting sentences: “Allow nothing.” and “Allow purchases under R\_\_\_.”
3. The owner completes the sentence, and can extend it with “and” and “or” like any other.
4. The page shows the sample purchases with what the default alone would approve and decline.
5. Saving the default offers “Upload default now”.

### Preview

Edits change a draft held in the browser. The page shows “Unsaved changes” in the status line while the draft differs from the saved library.

- Each edit calls `POST /admin/preview` after a short pause.
- The code view, toggled with Cmd+/ or Ctrl+/, slides in on the right and shows the real card program for the selected document plus the default. Each value on the `DIT` line is highlighted in the same colour as its token in the sentence.
- Under the code, sample purchases are listed one per line with their result, for example “R600, grocery store: approved by Groceries”, “R50, restaurant: approved by the default” and “R600, electronics: declined”.
- The sample purchases are a fixed list in `packages/schema/samples.ts` plus any the owner adds. “Run on Investec” sends one sample through `POST /admin/simulate` to confirm that Investec’s simulator agrees.

### Saving and uploading are separate

Saving stores the library on the server and never touches the card. Uploading is always its own action.

| Action | Where | Confirm |
| --- | --- | --- |
| Save | Status line, or Cmd+S | None |
| Upload a custom document | “upload” at the end of its sentence | Shows the name, the sentence and the duration |
| Upload default | “upload” at the end of the default | Shows the sentence |
| Re-upload | The “Card is out of date” notice in the status line | Shows what will be uploaded |
| Remove code | Status line menu | Two steps; the second states that the card will allow everything |
| Pair or revoke a device | “Devices” view | Pairing shows a one-time code and QR for 5 minutes |
| Read the audit log | “History” view | None |

When the saved default differs from the default on the card, the status line shows “Card is out of date” until the next upload.

### Other requirements

- Light (paper) and dark (night) themes from the design tokens.
- Every token is a real button with a text label for screen readers, visible focus, and contrast of at least 4.5 to 1.
- The page holds no bank credentials and no device secrets. It only ever calls the server’s `/admin` endpoints.
- The production build is static files served by the server, so there is one process and one port.

## 9. Watch app

The watch app in `android/wear` is the physical input: the owner taps a Morse code, the watch asks the server what it means, shows the document’s name, and uploads on a yes. It stores no documents and no codes, talks only to the phone, and declares no internet permission.

### Platform

- Wear OS, Kotlin, Compose for Wear OS. Minimum SDK 30. Built and tested on the author’s Galaxy Watch 8.
- Round display; screens are designed at 450 by 450 as in `design/`.
- Permissions: vibrate, and notifications for the end-of-timer prompt.
- The watch’s own screen lock protects the app. Dit adds no second PIN.

### Morse input

| Gesture | Meaning | Default timing |
| --- | --- | --- |
| Tap | Dot | Touch shorter than 350 ms |
| Hold | Dash | Touch of 350 ms or longer |
| Pause | Code finished | 1.3 seconds with no touch |
| Swipe right | Clear the code and start again |  |

The whole screen is the touch target. A code holds at most 5 symbols. The timing values are constants in `android/shared` so they can be tuned in one place.

The code works like a tapped PIN. The watch does not know which codes exist, and someone watching sees only a name appear.

### Screens

| Screen | Shows | Leaves when |
| --- | --- | --- |
| Ready | The Morse tree filling the circle, “Dit” in the centre, a small “tap, hold” hint, and what the card is running | First touch |
| Entering | The path through the tree lighting up symbol by symbol, and the letter reached so far | Pause, or swipe to clear |
| Looking up | A short progress ring while the server resolves the code | The answer arrives, or 10 seconds pass |
| Confirm | The document’s name and its duration: “Groceries, 30 minutes”, or “Groceries, until changed” for an untimed document. A Yes button. | Yes, or swipe away to cancel |
| Uploading | A progress ring | The result arrives, or 30 seconds pass |
| Live | For a timed document, a countdown ring with the name and time left. For an untimed one, the name and “until changed”. | The time ends, or another upload |
| Ended | “Groceries ended. Card is on default.” with “Keep default” and “Remove code” | Either choice, or ignored |
| Remove code | “The card will allow everything.” with a ring that fills while the owner holds for two seconds | Hold completed, or swipe away |
| Failed | “Upload failed” with what the card is running now | Tap |

- The watch shows the name only, never the sentence. The name is what the owner approves, so documents should be named for what they do.
- If the server has no document for the code, the watch shows “No document for that code” and returns to Ready. Nothing is uploaded.
- The default’s code goes through the same Confirm screen, with “Default” as the name.

### When a timed document ends

- The watch remembers one thing: the end time of the current timed upload. It uses it to draw the countdown and to raise the Ended prompt, as a notification if the app is closed.
- “Keep default” closes the prompt and sends nothing. The card is already on its default.
- “Remove code” opens the Remove code screen. Completing the hold uploads the open program.
- Ignoring the prompt changes nothing. The default stays.

### Haptics

| Event | Pattern |
| --- | --- |
| Dot registered | One short tick |
| Dash registered | One longer tick |
| Name arrived, waiting for Yes | Double tick |
| Uploaded | One long, rising buzz |
| Timed document ended | Two soft buzzes |
| Failed, or no document for the code | Three short buzzes |

### Messages

The watch uses Wearable Data Layer messages to the phone. Each request carries a `requestId` and gets one reply.

| Message path | Direction | Content |
| --- | --- | --- |
| `/dit/v1/resolve` | Watch to phone, then reply | The code; the reply holds the name, kind, minutes and library revision, or no match |
| `/dit/v1/upload` | Watch to phone, then reply | The target and revision; the reply is the server’s upload answer |
| `/dit/v1/confirm` | Watch to phone, then reply | The confirm token for “Remove code” |
| `/dit/v1/status` | Watch to phone, then reply | Nothing; the reply is the card’s status |

### Failure handling

| Situation | Watch behaviour |
| --- | --- |
| Phone not connected | “Phone not reachable, card unchanged”; nothing is sent or kept for later |
| No reply to a lookup within 10 seconds | “Server not reachable, card unchanged” |
| No reply to an upload within 30 seconds | “No answer”; asks for the card’s status and shows it. It does not send the upload again. |
| Result `stale` | Looks the code up again and shows Confirm with the current name |
| Result `no_default` | “Set a default on the documents page first” |
| Result `failed` | The Failed screen, with what the card is running |
| Watch restarts while a timed document is live | Asks for the card’s status on opening, and shows the countdown from the end time in the answer |

### Later, if time allows

- A tile that opens straight to the Ready screen.
- A watch-face complication that shows the minutes left.

## 10. Phone app

The phone app in `android/phone` does two jobs: it relays the watch’s requests to the server, and it is a full client by itself, so Dit works without a watch. It holds the device secret and signs every request. It never holds bank credentials.

### Platform

- Android, Kotlin, Jetpack Compose. Minimum SDK 26.
- The phone must have a WireGuard tunnel to the server’s network. The app does not manage WireGuard; it only reports when the server cannot be reached.

### Screens

| Screen | Shows | Actions |
| --- | --- | --- |
| Home | What the card is running, an “out of date” banner when needed, and the list of documents by name | Tap a document to confirm and upload; “Upload default” button; “Re-upload” on the banner |
| Confirm sheet | The document’s name, its sentence and its duration | Yes or cancel |
| Menu | “Remove code” | Two-step confirm; the second states that the card will allow everything |
| Setup | Server address, pairing status, a connection test | Scan the pairing QR or type the code; change the server |
| About | Version, the paired device name, a link to the repository | Unpair |

The phone shows the full sentence on its confirm sheet because it has the room. While a timed document is live, the app shows an ongoing notification with the time left and an “Upload default” action.

### Server setting and pairing

- The server address is a setting, so the app can point at any Dit server reachable from the phone: a subnet address behind Tunneld, an address on a WireGuard hub, or a development machine.
- Plain `http` is accepted only when the host resolves to a private address: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, or loopback. Any other host must use `https`. The check runs on the resolved address at request time.
- Pairing: the documents page shows a QR code holding the server address and a one-time pairing code. The app scans it, calls `POST /v1/pair`, and stores the device id and secret using the Android Keystore.
- Changing the server address removes the stored pairing. A secret made for one server is never used with another.
- A device can be revoked from the documents page at any time. A revoked phone gets `401` and shows “This phone is no longer paired”.

### Relay behaviour

A `WearableListenerService` receives the watch’s messages (section 9).

1. Build the matching server request, keeping the watch’s `requestId`.
2. Sign it and send it. Lookups and status time out after 8 seconds, uploads after 25 seconds.
3. Send the server’s answer back to the watch as the reply.

If the server cannot be reached, the phone replies with `failed` and the reason “server unreachable”. It never retries by itself and never keeps a request for later: an upload that arrives late could change the card when the owner no longer expects it.

### What the phone stores

| Item | Where | Notes |
| --- | --- | --- |
| Device id and secret | Keystore-backed encrypted storage | Removed on unpair or server change |
| Server address | App preferences |  |
| The end time of the current timed upload | App preferences | For the notification only |

The document list is fetched each time the Home screen opens and is not kept.

## 11. Network setup

The server is never exposed to the internet: clients reach it over WireGuard or not at all. The repository documents three ways to run Dit, so that any builder can reproduce it without the author’s hardware.

| Path | For | Needs | Documented in |
| --- | --- | --- | --- |
| A. Local only | Trying Dit, development, judges | A laptop with Node | `docs/SETUP.md` |
| B. WireGuard hub on a VM | Builders without Tunneld | A small VM with a public address, a home server, a phone with the WireGuard app | `docs/NETWORK.md`, `scripts/wireguard` |
| C. Tunneld | The author’s setup, used in the demo | A Tunneld gateway and an enrolled machine | `docs/NETWORK.md` |

Paths B and C have the same shape: a machine on the internet takes connections in, and the home side dials out to it. No port is opened on the home router in either.

### Path A: local only

1. `pnpm install`, then `pnpm dev`. The server starts in mock mode on `127.0.0.1:8787` and serves the documents page.
2. `pnpm sim pair` pairs a simulated device. `pnpm sim code .-` looks a code up and uploads it, exactly as the phone would.
3. The Android apps run in emulators and reach the server with `adb reverse tcp:8787 tcp:8787`.
4. To use a real card, set the Investec variables and `DIT_INVESTEC_MODE=live`.

This path is the hardware simulation Investec accepts: `scripts/sim` stands in for the watch, and `SETUP.md` explains how the same request comes from the real device.

### Path B: WireGuard hub on a VM

Scripts in `scripts/wireguard` build a three-peer network: a hub on the VM, the home server, and the phone. This is the only network path the repository scripts besides Tunneld.

| Script | Runs on | Does |
| --- | --- | --- |
| `setup-hub.sh` | The VM | Installs WireGuard tools, creates the hub’s keys and interface (`10.77.0.1/24`, UDP 51820), and adds forwarding and firewall rules |
| `setup-home.sh` | The home server | Creates the home peer (`10.77.0.2`), which dials out to the hub and keeps the connection alive every 25 seconds |
| `add-phone.sh <name>` | The VM | Creates a phone peer and prints its config once, as text and as a QR code for the WireGuard app |
| `remove-peer.sh <name>` | The VM | Removes a peer |
| `status.sh` | Either | Shows peers and their last handshake, with keys hidden |

Requirements for the scripts:

- Safe to run twice: a second run changes nothing.
- A phone’s private key is shown once and never written to disk on the hub.
- The hub forwards a phone only to the home server’s Dit port. Everything else between peers is dropped.
- The hub runs no Dit code and holds no Dit or Investec secrets.
- A `--dry-run` flag prints what would change.

On this path the hub decrypts and re-encrypts packets as it forwards them, so it could read request contents. It cannot forge or replay them, because every request is signed (section 7). `NETWORK.md` says to use a VM the builder controls.

### Path C: Tunneld

[Tunneld](https://tunneld.io) is the author’s separate, earlier project ([source](https://github.com/toreanjoel/tunneld), Apache 2.0). It turns a dual-NIC ARM64 single-board computer into a wired gateway for a private subnet, with a WireGuard overlay. Its purpose is to give small boards that would otherwise be recycled or wasted a real job: managing a subnet and giving access to the machines and services on it.

Dit does not include or depend on any Tunneld code. Tunneld is the network Dit runs on in the demo, and it is credited as prior work in `CREDITS.md`, in a “Built on” section of the README, on the architecture diagram and in one sentence of the video.

The author’s setup:

- Tunneld runs on a NanoPi R3S. The Mac mini that runs the Dit server is plugged into the gateway’s LAN port and is an ordinary device on its subnet.
- The phone is enrolled in Tunneld as a WireGuard client. Tunneld shows the client config once and does not store its private key.
- At home the phone connects to the gateway directly on UDP 51822. Away from home it connects to an enrolled VPS on UDP 51822, which forwards the packets to the gateway. The VPS is only a door: it never sees the client’s key.
- A new client has no LAN access until the gateway grants it access to a specific device. The phone is granted access to the Mac mini only.
- The phone app’s server address is the Mac mini’s subnet address and the Dit port. The Mac mini is given a fixed address.

### Transport security

Traffic between the phone and the WireGuard endpoint is encrypted by WireGuard. Inside the home subnet, requests are plain HTTP, because the network is wired, private and has no TLS. Every request is still signed, so a device on the subnet cannot forge or replay one. `SECURITY.md` states this plainly.

## 12. Security and privacy

Dit’s safety rests on five rules: the card declines by default, a fallback is always underneath, time is enforced on the card, bank credentials never leave the server, and nothing is reachable from the internet. This section is the source for `SECURITY.md`.

### Design rules

- **Deny by default.** The card program approves only explicit matches. An error declines.
- **The default is always there.** Every upload carries the default, so the card never ends up with only a preset and no fallback.
- **Time is on the card.** A timed document’s end time is in the code. A server that is off, or a phone with no signal, cannot leave the card open past that time.
- **Devices send codes, not code.** A device can only pick a document that already exists on the server. Card code comes from one fixed template.
- **Confirm before upload.** The owner sees the document’s name and says yes. “Remove code” takes a second, deliberate step.
- **All or nothing.** An upload is verified by reading the card back, or it is reported as failed. Nothing is queued to happen later.
- **Nothing in, nothing out.** The server accepts no connections from the internet. The card code sends nothing anywhere.

### Threats and controls

| Threat | Controls | What remains |
| --- | --- | --- |
| Card stolen, cloned or skimmed | Declines unless a document allows the purchase | Whatever the default allows, and whatever a live custom document allows until it ends |
| Watch taken while unlocked | Watch screen lock; codes are not stored or shown on the watch; a thief must know a code | Someone who knows a code can upload that document. They cannot write a new one. |
| Phone taken | Phone lock; secret in the Keystore; revoke the device on the documents page | Until revoked, the phone can upload existing documents and “Remove code” |
| “Remove code” used carelessly | Two-step confirm that states the card will allow everything | The card is fully open until the next upload |
| An untimed custom document left on the card | The status line and the watch’s Ready screen always show what the card is running | It stays until the owner uploads something else |
| Someone else on the tunnel or LAN | Every device request is signed; admin pages need a password; devices are paired with one-time codes | Requests are plain HTTP inside the subnet, so document names are visible to a device that can sniff it |
| Replayed or duplicated request | Timestamp window, nonce store, idempotent request ids | None known |
| Injected code or values | Zod validation; fixed template; data written with `JSON.stringify`; local evaluation before upload | None known |
| Server off or crashed | Nothing depends on it after an upload | New uploads are impossible until it is back |
| Server compromised | Dedicated user account; credentials in environment variables or the macOS Keychain; owner-only files; no public listener; small dependency set; audit log | An attacker with the credentials can upload any card code. Recovery: revoke the API keys in Investec Online and block the card in the Investec app. |
| Investec API unavailable | Uploads fail and say so | The card keeps its last program |
| Secrets committed to the repository | `.env.example` only; `.env` ignored; secret scan in CI and as a pre-commit hook | None known |

### The default is the main dial

The default decides how much a thief can do and how much the owner depends on the server. A generous default means the owner is rarely stuck and a thief gets more. A tight default is safer and leans on presets. The guided setup says this in one line and shows what the chosen default approves.

### Credentials

| Secret | Lives | Never appears in |
| --- | --- | --- |
| Investec client id, secret and API key | Server environment only | The repository, the web page, the apps, logs, card code |
| Card key | Server environment only | Logs (masked to the last 4 characters), the apps |
| Device secrets | Server database; phone Keystore | The watch, logs, any message body |
| Documents page password | Stored as a hash in the environment | The repository, logs |
| Morse codes | Server database | The watch, the card code |

### Privacy

- Dit does not read balances or transaction history, and stores no transaction data.
- Card code sends nothing to the server or anywhere else. There is no “then” clause.
- The audit log records uploads only: time, which device, which document, the result and the code hash.
- The demo video, screenshots and README show the watch, document names and the result at the till. Account numbers, card numbers, names and balances never appear.
- The repository’s design artwork uses a fictional card. `README.md` says the artwork is illustrative and that Dit runs on the owner’s own Investec Programmable Card.

### If a purchase is declined unexpectedly

1. Check what the card is running, on the watch or phone.
2. Upload the preset that covers the purchase, or pay within the default.
3. If the server cannot be reached and the purchase must go through, switch off programmable card code for the card with Investec, then pay normally. Switch it back on afterwards and upload again.

`SETUP.md` tells every new user to test with a small real purchase before relying on Dit.

### Hardware safety

Dit uses only unmodified consumer devices: a watch, a phone, a small computer and a network gateway on their own power supplies. It has no custom electronics, no mains wiring and no moving parts, and it does not connect to an ATM, a payment terminal or any safety-critical system.

## 13. Testing and first checks

A handful of facts about the card API and the devices are checked before anything is built on them. The scripts for the API checks live in `scripts/validate`, and their results are recorded in `KNOWLEDGE.md`.

### First checks

| # | Question | How to check | What it changes |
| --- | --- | --- | --- |
| V1 | What does the `authorization` object contain? | Simulate a purchase against code that logs the whole object. This is the first step of the build. | Fixes the field paths in `read()`, and decides which conditions the sentence can ever offer |
| V2 | Does `Date.now()` work in card code, and how far is the card’s clock from the server’s? | Simulate code that logs `Date.now()` and compare | Expected to work, since card code is plain JavaScript. A large offset is added as a margin when the end time is written. |
| V3 | How long after an upload does a real purchase follow the new code? | Upload a tight default, then a preset, and time a small real purchase after each | Sets the advice in `SETUP.md` and the pacing of the demo. Presets are set ahead of the till, so this is not critical. |
| V4 | Does the read-back return exactly what was saved? | Save, publish, read back, compare hashes and parse the `DIT` line | If whitespace differs, compare the parsed `DIT` data instead of the hash |
| V5 | Does a timed document end by itself while the default keeps working? | Upload a preset ending one minute ahead; simulate before and after | Confirms flow B. Confirmed in the simulator on 19 December 2026; the default part is still to be checked with the real template. |
| V6 | Are there rate limits on save and publish, and how long does a token last? | Ten uploads in ten minutes; note any refusals | A minimum gap between uploads, shown in the apps |
| V7 | How long does watch to phone to server take, and does it work with the phone’s screen off? | A test message through the Wearable Data Layer and one HTTP call | A foreground service on the phone if needed |
| V8 | Can the phone, on mobile data, reach the Mac mini through Tunneld? | Open the server’s health endpoint from the phone | Fall back to path B |
| V9 | Is a purchase charged to the card number without the card present, such as an online or recurring charge, seen by card code? | Simulate, and one small real online purchase | Whether the default must allow for such charges |

### Automated tests

| Layer | What is tested | Tool |
| --- | --- | --- |
| Schema | Valid and invalid libraries; every cross-library check; `renderSentence` for each example in section 5 | Vitest |
| Compiler | Snapshots, sample purchases, expiry edge, open program, malformed input, `readCardData` round trip, property test (section 6) | Vitest |
| Investec client | Request shapes and error handling against recorded responses; the mock behaves like the live client | Vitest |
| Server | The three rules; each result code; a failed save, publish and read-back; idempotent repeats; nonce and timestamp rejection; status for each kind of program; out-of-date detection | Vitest with the mock client |
| End to end | Pair, resolve, upload, status and “Remove code” through the real HTTP API in mock mode | `scripts/sim` in CI |
| Android shared | Morse decoding from touch timings; request signing | JUnit |

The TypeScript and Kotlin signing code are tested against the same file of test vectors, `testdata/signing-vectors.json`, so the phone and the server cannot drift apart.

### Manual acceptance checks, on the real card

- [ ] With a tight default uploaded, a real purchase above it is declined.
- [ ] Tap the preset’s code on the watch, say yes, and the watch shows “Uploaded” with a countdown.
- [ ] The same purchase is now approved.
- [ ] A purchase the preset does not cover is still declined.
- [ ] A purchase the default covers is approved before, during and after the preset.
- [ ] With the server, phone and watch all off, a purchase inside the preset’s time is approved, and one after its end time is declined.
- [ ] The watch shows the Ended prompt, and ignoring it changes nothing.
- [ ] “Upload default” during a preset returns the card to the default at once.
- [ ] After editing the default, the page shows “Card is out of date”, and “Re-upload” clears it.
- [ ] “Remove code” needs both steps, and afterwards any purchase is approved.
- [ ] With the phone in flight mode, the watch reports that the card is unchanged.

### Continuous integration

Every push runs lint, type checks, all automated tests and a secret scan. The Android projects are built and unit-tested in the same workflow.

## 14. Submission deliverables

Investec judges the repository, a video of three minutes or less and a submission form, so each required item below has a named file and a stated content. Nothing in this section is optional.

### Documents

| File | Must contain |
| --- | --- |
| `README.md` | The one-line pitch; the problem and who has it; a photo of the watch and card; the architecture diagram; how it works in five steps; an example document and the code it compiles to; the three setup paths with a link to `SETUP.md`; the video link; the safety summary; a “Built on Tunneld” section; team members and contributions; what existed before the challenge; a line that the author would be glad to help build this natively; licence |
| `docs/SETUP.md` | Requirements; path A in under ten commands; getting Investec API credentials and the card key; switching to live mode; the guided default; a first-run checklist ending in a small real purchase; building and installing the two Android apps; pairing; troubleshooting |
| `docs/NETWORK.md` | Path B with the hub scripts; path C with Tunneld; how to confirm the phone can reach the server |
| `docs/ARCHITECTURE.md` | The diagram; each component’s job; the data flow for an upload and for a timed document ending; where secrets live |
| `docs/API.md` | Every endpoint, its request and response, the signing scheme, result codes |
| `docs/PARTS.md` | The parts list below with quantity and estimated cost in rand, and the cheaper alternative for each part |
| `docs/DEMO.md` | The video script and shot list |
| `docs/SPEC.md` | This spec, exported as Markdown |
| `SECURITY.md` | Section 12 of this spec, kept current with what was built |
| `KNOWLEDGE.md` | Results of checks V1 to V9; what worked; what failed and why; what the next builder should know about uploading card code, time in card code and Wear OS messaging |
| `CREDITS.md` | Tunneld as the author’s prior work, with links; fonts (Fraunces and DM Mono, SIL Open Font License); every library and community tool used; the AI tools used in the build, if the author chooses to list them |
| `LICENSE` | The MIT License |

### The “Built on Tunneld” section

A short section in the README, not a second pitch. It says three things:

- Dit’s demo runs on Tunneld, the author’s own open-source gateway, which existed before the challenge.
- Tunneld gives small single-board computers that would otherwise go to waste a job: running a private subnet with secure remote access. The gateway in the demo is one such board.
- Dit does not need Tunneld. Path B works with any VM.

### Parts list

| Part | Quantity | Role | Alternative for other builders |
| --- | --- | --- | --- |
| Investec Programmable Card | 1 | The card being controlled | None |
| Samsung Galaxy Watch 8 | 1 | Morse input and haptic output | Any Wear OS 3 or later watch; or no watch, using the phone |
| Android phone | 1 | Relay, signer and stand-alone client | Any Android 8 or later phone |
| Mac mini | 1 | Runs the Dit server | Any always-on computer that runs Node, such as a Raspberry Pi |
| NanoPi R3S | 1 | Runs Tunneld, the private gateway | Not needed on path B |
| VPS | 1, monthly | The way in to the WireGuard network when away from home | Needed on paths B and C |
| Ethernet cable | 1 | Connects the Mac mini to the gateway |  |

- [ ] Add the estimated cost in rand for each part to `docs/PARTS.md`.

### Demo video

The heart of the video is one real card at one real till: declined, a tap on the wrist, approved. Only the watch, the documents page and the result at the till are shown. No card number, name, slip or balance is in frame.

| Time | Shot |
| --- | --- |
| 0:00 to 0:15 | The pitch in one line. The card is on its default. |
| 0:15 to 0:35 | At the till: a purchase above the default is declined. |
| 0:35 to 1:05 | Close-up of the wrist: tap the code, the Morse tree lights up, the name appears, Yes, the buzz, the countdown. |
| 1:05 to 1:25 | Same card, same till: approved. |
| 1:25 to 1:50 | The documents page: the sentence for that preset, one value changed, the `DIT` line changing beside it, the sample purchases updating. |
| 1:50 to 2:15 | The countdown ends. The watch says the card is on default. Nothing was uploaded, and the server can be shown switched off. |
| 2:15 to 2:40 | The architecture diagram: one request’s path, nothing public. One sentence on Tunneld and the small board it runs on. |
| 2:40 to 3:00 | The repository, the three setup paths, and the offer to help build it natively. |

A dry run before filming measures how long an upload takes to reach the card (check V3), so the cut between the wrist and the second attempt is honest.

### Submission checklist

- [ ] Repository is public and has a `LICENSE` file with the MIT License.
- [ ] No secrets in the repository or its history; the secret scan passes.
- [ ] `README.md` covers problem, user, solution, how it works, team and prior work.
- [ ] `docs/SETUP.md` was followed from a clean clone on a second machine.
- [ ] Architecture diagram is in the README and in `docs/images/`.
- [ ] `docs/PARTS.md` has quantities and costs in rand.
- [ ] `SECURITY.md`, `KNOWLEDGE.md` and `CREDITS.md` are complete.
- [ ] At least one clear photo of the watch and card, plus screenshots of the documents page, are in `docs/images/`.
- [ ] Video is three minutes or less, and the link opens in a private browser window.
- [ ] Account numbers, card details, names and balances appear nowhere.
- [ ] Every link in the README opens, including the Tunneld links (section 18).
- [ ] The [submission form](https://forms.cloud.microsoft/r/CL3D9fJMaD) is filled in, with team members and contributions and the offer to help build it natively, before Sunday 10 January 2027 at 23:59 SAST.

## 15. Milestones

The build runs in six phases from 19 December 2026 to the deadline on Sunday 10 January 2027 at 23:59 SAST, with the last day kept free as a buffer.

| Phase | Dates | Tasks |
| --- | --- | --- |
| Checks and compiler | 19 to 21 December 2026 | 1 to 6 |
| Server and documents page | 22 to 27 December 2026 | 7 to 14 |
| Phone and watch apps | 28 December 2026 to 3 January 2027 | 15 to 21 |
| Hardening and tests | 4 to 7 January 2027 | Acceptance checks in section 13 |
| Docs and demo video | 8 to 9 January 2027 | Section 14 |
| Submit | 10 January 2027, by 23:59 SAST | Submission form |

Each phase starts only when the one before it works end to end; the server comes first, because the documents page and both apps need its API.

### Build tasks, in order

The server is built first, then the phone, then the watch. Each task is small enough for one session with a local coding model, names what it creates, and has a test that proves it is done. No task depends on a later one.

| # | Task | Creates | Done when |
| --- | --- | --- | --- |
| 1 | Workspace skeleton | Root `package.json`, pnpm workspace, TypeScript and Vitest config, CI workflow | `pnpm test` and `pnpm lint` pass on an empty project |
| 2 | Investec client, read-only | `packages/investec`: token, list cards | `scripts/validate` prints the cards with numbers masked |
| 3 | Checks V1 and V2 | `scripts/validate` simulation scripts | The `authorization` object and the clock result are saved in `KNOWLEDGE.md`, and the field paths for `read()` are known |
| 4 | Schema | `packages/schema`: section 5 in full, shop types, `renderSentence` | Every example sentence in section 5 renders exactly; invalid libraries are refused |
| 5 | Compiler | `packages/compiler`: template, `compile`, `evaluate`, `readCardData` | Every compiler test in section 6 passes |
| 6 | Investec client, write | Save, publish, read published code, simulate; the mock client | Checks V4, V5 and V6 run against the real card and are recorded |
| 7 | Server storage and library | `apps/server`: SQLite, admin login, read and save library | A saved library survives a restart; an invalid one is refused |
| 8 | Upload, status, resolve | The upload pipeline and `/v1/upload`, `/v1/status`, `/v1/resolve`, `/v1/documents` | Server tests for the three rules and every result code pass in mock mode |
| 9 | Pairing and signing | Pairing codes, request signing, nonces, request ids, `testdata/signing-vectors.json` | Unsigned, replayed and repeated requests behave as section 7 says |
| 10 | Simulator | `scripts/sim`: pair, code, upload, status | The end-to-end test passes in CI |
| 11 | First live upload | Nothing new | A default and a preset are uploaded to the real card from the simulator; check V3 recorded |
| 12 | Documents page, read-only | `apps/web`: the list of sentences and the status line | The example library renders as in section 5 |
| 13 | Sentence editor | Tokens, and the `and`, `or`, `for` behaviour | A new document can be written and saved with the keyboard alone |
| 14 | Setup, preview and upload | Guided default, code view, sample purchases, upload and confirm flows, devices, history | A fresh install can go from no default to a verified upload on the page |
| 15 | Android shared | Message types, signing, Morse decoder | JUnit passes, including the shared signing vectors |
| 16 | Phone client | Setup, pairing, document list, confirm sheet, upload, status | A preset is uploaded to the real card from the phone; check V8 recorded |
| 17 | Phone relay | The listener service for watch messages | A test message from the watch gets the server’s reply |
| 18 | Watch input | The Ready and Entering screens, the Morse tree, haptics | Codes are decoded correctly on the watch, with no network |
| 19 | Watch upload | Looking up, Confirm, Uploading, Live and Failed screens | The full path works from the wrist; check V7 recorded |
| 20 | Watch end of timer | The Ended prompt and the Remove code screen | Both choices behave as section 9 says |
| 21 | Network scripts | `scripts/wireguard`, `docs/NETWORK.md` | Path B works from a clean VM |

Tasks 1 to 6 are the first phase, 7 to 14 the second, 15 to 21 the third. The fourth phase is the manual acceptance checks in section 13 and polish; the fifth is the documents and video in section 14.

### What to cut, in this order, if time runs short

1. The watch tile and complication.
2. The hover links between the sentence and the code line (the code view itself stays).
3. “Run on Investec” in the preview (local results stay).
4. The phone’s countdown notification.

These are never cut, because they are what the entry is judged on: Morse input on the watch, the name-and-yes confirm, the default plus one custom document, the end time checked on the card, the read-back check, and the three setup paths.

## 16. Decisions, open questions and risks

The design is frozen. This section records what was settled so it is not reopened during the build, the few choices still open, and the facts the first checks must confirm.

### Settled on 19 December 2026

| Question | Decision |
| --- | --- |
| How does a timed document end? | On the card, by comparing its clock with an end time the server wrote at upload. The server has no timers and undoes nothing. |
| What is on the card? | The current default plus at most one custom document, uploaded as one program that replaces everything |
| Can a custom document tighten the default? | No. Custom documents only add to it. |
| Can anything be uploaded without a default? | No. The server refuses and guides the owner to make one. |
| What happens when the default is edited? | Nothing on the card until the next upload. The server reports “out of date” by reading the card’s code. |
| What does the watch store? | No documents and no codes. It asks the server what a code means. |
| What does the watch show before an upload? | The document’s name and duration, then a Yes |
| What happens when a timed document ends? | The watch offers “Keep default” or “Remove code”. Ignoring it keeps the default. |
| What is “Remove code”? | An upload of a program that allows everything, behind a two-step confirm |
| Is there a “then” clause or any side effect? | No. Nothing leaves the card, and nothing is public. |
| Which conditions exist? | Amount and type of shop, plus the duration. No country. More only after check V1. |
| Is a purchase count kept inside a window? | No. The tagline changes instead. |
| How is the demo filmed? | Real purchases: declined, wrist tap, approved |
| Which network paths are scripted? | A WireGuard hub on a VM, besides Tunneld and local-only |
| What is built first? | The server |

### Still open

- [ ] **The new tagline.** “One purchase at a time” is retired. Proposed: “A card that waits for your signal.” The cover artwork in `design/` changes with it.
- [ ] **Design files to bring in line.** The documents page screens use the old sentence form; the watch needs Confirm (name only), Live and Ended screens; the code view should show the real JavaScript program.
- [ ] **Longest timed document.** Set to 240 minutes as `MAX_MINUTES`. Change the constant if a longer preset is wanted.
- [ ] **A clause with no amount.** The schema allows “Allow purchases only at fuel stations.” Keep, or require an amount in every clause.
- [ ] **Android package name.** Needed before the first build. The app name is “Dit”.
- [ ] **Reference projects and libraries.** Any to follow should be linked in section 17 before the build starts.

* [ ] **A truer “Remove code”.** The `investec-api` library exposes a call that switches a card’s programmable feature on and off. If that works on the author’s card, “Remove code” can switch the feature off instead of uploading an allow-everything program, and it is also the last-resort fallback in section 12. Check it during task 6, then choose one.

### Facts the first checks confirm

| Question | Checked by | Assumed until known |
| --- | --- | --- |
| The exact fields on the `authorization` object | V1 | `centsAmount` and merchant.category.code are present, both as strings. Confirmed in the simulator on 19 December 2026. |
| The card’s clock, and its offset from the server’s | V2 | `Date.now()` works in the simulator and returns UTC milliseconds. Confirmed on 19 December 2026; the offset from the server’s clock is still to be measured. |
| Time from upload to effect | V3 | A few seconds |
| Whether the read-back is byte-identical | V4 | Yes |
| The headers Investec’s token endpoint needs | Investec’s authentication guide, then task 2 | Client credentials with the API key header, as in community examples |
| Rate limits on save and publish | V6 | None that matter at a few uploads a day |
| Whether card-not-present and recurring card charges reach card code | V9 | Yes, so the default must allow any the owner relies on. Debit orders against the account never involve the card. |
| Where card code is switched off with Investec, for the last-resort fallback | The author’s own account | Documented once confirmed |
| Whether clients resolve `*.tunneld.lan`, and whether a Tunneld resource can point at the Mac mini | V8 | Use the Mac mini’s subnet address |
| The starting merchant category code lists | Investec’s merchant reference data | The lists in section 5 |

### Risks

| Risk | Effect | Response |
| --- | --- | --- |
| An upload takes minutes to reach the card | The demo needs a longer pause; daily use is unaffected because presets are set ahead | Measure with V3 before filming |
| The default is set too tight for daily life | Declines on the author’s only card | The guided setup shows what the default approves; start generous and tighten |
| The default is set too loose | A stolen card can do more | Same screen; the README says the default is the main dial |
| Five links between wrist and card | More ways for an upload to fail | Each failure has its own message; the card never changes on a failure; the phone works without the watch |
| The watch app takes longer than planned | The demo lacks the physical input | Tasks 18 and 19 come before any polish; the tree drawing can be simplified |
| A bug uploads a looser program than intended | Card open more than expected | Local evaluation before every upload; property tests; read-back; the audit log |
| A local model drifts from the spec | Rework | The schema and card program are given in full; each task has a test; the settled table above is the reference |
| Judges cannot run it | Lower documentation score | Path A runs on any laptop in mock mode, with the simulator standing in for the watch |

## 17. References and credits

These are the sources this spec was written against, read on 18 and 19 December 2026.

| Source | Used for |
| --- | --- |
| [Q4 2026 Bounty Challenge: Make Money Move](https://investec.gitbook.io/programmable-banking-community-wiki/get-building/build-events/q4-2026-bounty-challenge-or-make-money-move) | Requirements, safety rule, submission items, judging weights, dates |
| [How to use the Cards API](https://investec.gitbook.io/programmable-banking-community-wiki/get-started/card-quick-start-guide/how-to-use-the-cards-api) | Base URL, save, publish and simulate calls, card code function signatures |
| [Investec Programmable Card endpoint listing](https://developers.qodex.ai/investec-programmable-banking/investec-programmable-card) | Paths for the token, published code, executions and environment variable calls. A third-party listing, to be checked against Investec’s own reference. |
| [Investec Developer API reference](https://developer.investec.com/api-reference) | The authority for every endpoint; not read in full for this spec, so each call is verified by the first checks |
| [Tunneld source and README](https://github.com/toreanjoel/tunneld) | The WireGuard overlay, client enrolment, per-device access, what Tunneld leaves out |
| [tunneld.io](https://tunneld.io) | What Tunneld is, for the prior-work credit |
| [Investec community projects](https://github.com/Investec-Developer-Community/Community-Projects) | What other card projects do, for positioning |
| Dit identity package (`design/`) | Logo, colours by value type, fonts, watch and page screens |

### Credits to carry into `CREDITS.md`

- Tunneld: the author’s own earlier project, Apache 2.0, used as the network in the demo and not included in this repository.
- Fraunces and DM Mono: SIL Open Font License.
- Any library or community tool used in the build, added as it is adopted.

### Reference projects and libraries

| Reference | Use it for | How |
| --- | --- | --- |
| [investec-api](https://github.com/FrikkieSnyman/investec-api) (MIT, npm `investec-api`) | The live Investec client: token handling, list cards, saved and published code, publish, simulate, executions | Wrapped behind the `CardApi` interface in `packages/investec`, pinned to an exact version, credited in `CREDITS.md`. The mock implements the same interface. If a call breaks, it is replaced inside the wrapper. |
| The author’s existing Wear OS project (local folder) | Gradle setup, Wear OS build and wireless deployment, the Wearable Data Layer wiring | Kept in a `reference/` folder that is ignored by git. The agent reads it for setup only. Any code carried over is listed in `CREDITS.md` as prior work. |

Add further projects and libraries to this table before the task that needs them.

## 18. Tunneld: to do before Dit ships

Dit’s README, diagram and video all point at Tunneld, so Tunneld’s public pages should be ready before the Dit repository goes public. This is about an hour of work, done after Dit is finished and before the submission.

The notes below come from reading tunneld.io on 18 and 19 December 2026 and a copy of the GitHub page from late October, so some may already be done.

- [ ] **Put the reuse story on the landing page.** The site sells the private gateway and remote access well. It does not say that Tunneld gives a small board that would otherwise be wasted a real job. That is the line people will remember, and Dit’s README will repeat it.
- [ ] **Remove `zrok` and `openziti` from the repository topics.** The README says both are out of scope, and the tags send the wrong signal.
- [ ] **Tag a release.** The site showed v0.19.24, while the repository’s Releases section was empty.
- [ ] **State the current version in the README.**
- [ ] **Check that docs.tunneld.io loads without JavaScript.** A text-only fetch returned the page shell with no content, which is what link previews and search tools see. Pre-rendering fixes it.
- [ ] **Add a short guide: “Reach a home server from your phone”.** It is the exact setup Dit uses: enrol a VPS, enrol the phone as a client, grant it one device. Dit’s `docs/NETWORK.md` links to it instead of repeating it.
- [ ] **Write down what Dit’s build finds out.** Whether WireGuard clients resolve `*.tunneld.lan`, whether a resource can point at a device Tunneld does not manage, and how to give a device a fixed address.
- [ ] **List Dit as something built on Tunneld,** on the site or in the README, once the Dit repository is public.
- [ ] **Open every Tunneld link in Dit’s README** in a private window on the day of submission.
