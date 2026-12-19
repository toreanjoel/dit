# Knowledge notes

What was checked, what was learned, and what the next builder should know.
Newest entries go at the bottom of each section. Account numbers, card ids,
card keys and tokens are always masked.

## Confirmed facts

These are true as tested. Code must agree with them.

| Fact | Checked | Where |
| --- | --- | --- |
| Card code can read the clock. `Date.now()` returns UTC milliseconds. | 2026-12-19 | Simulator |
| The purchase amount is at `authorization.centsAmount`, as a string. | 2026-12-19 | Simulator |
| The shop's category code is at `authorization.merchant.category.code`, as a string. | 2026-12-19 | Simulator |
| A time check in card code ends by itself. No new upload is needed. | 2026-12-19 | Simulator |
| After an approval the `afterTransaction` hook runs. After a decline the `afterDecline` hook runs. | 2026-12-19 | Simulator |
| Nothing in `authorization` says whether a purchase was online or in person. | 2026-12-19 | Simulator |
| All 16 MCC codes in the section 5 shop lists are in Investec's supported merchant list (283 codes, supplied by the author). | 2026-12-19 | Author-supplied list |
| The simulate endpoint requires `MerchantName` and `Simulationcode` fields that investec-api 2.0.0 does not model; without them it answers 400. Values still unknown. | 2026-12-19 | Live API, check V5 |
| Card read-back is byte-identical to what was saved (check V4, real card). | 2026-12-19 | Live API, check V4 |
| The library's simulate error text includes the full card key; scripts must scrub it before printing. | 2026-12-19 | Live API, check V5 |
| The simulate body, exactly as Investec's Cards API guide writes it: `{"simulationcode": "<the whole card program as one string>", "centsAmount": "5050", "currencyCode": "zar", "merchantCode": 5462, "merchantName": "The Coders Bakery", "merchantCity": "Cape Town", "countryCode": "ZA"}`. `simulationcode` is the code itself, not an id. | 2026-12-19 | Author, Investec Cards API guide |
| The investec-api 2.0.0 `simulateFunctionExecution` did not send `merchantName` or `simulationcode`; the library forwards the input object untouched, so the live client now sends the guide's full body through it. | 2026-12-19 | Live API, check V5 |
| Check V5 passes on the real card: the timed custom is approved before its end and declined after it, and the default approves at both moments. | 2026-12-19 | Live API, check V5 |

## Check V1: what does card code receive?

**Date:** 2026-12-19, Investec Online card code simulator.

**Code used:**

```js
const beforeTransaction = async (authorization) => {
  console.log("now", Date.now(), new Date().toISOString());
  console.log("auth", JSON.stringify(authorization));
  return true;
};
const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};
```

**Result (account number and card id masked):**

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

**What it means for the build:**

- `read()` in the card program is correct as written in the spec:
  `Number(authorization.centsAmount)` and `Number(authorization.merchant.category.code)`.
- Both values are strings, so they must be converted before comparing.
- The category also has a readable `key` ("bakeries"). The build uses the numeric `code`.
- Country is available (`merchant.country.code`) but version 1 does not use it.

## Check V2: can card code read the time?

**Date:** 2026-12-19, same run as V1.

**Result:** the log line was `now 1797684436667 2026-12-19T12:47:16.667Z`.
The log entry's own timestamp was the same instant, so the value is real UTC time
in milliseconds. In that run, `Date.now()` was about 1.6 seconds after the
purchase's own `dateTime`.

**What it means for the build:** the server can write a fixed end time into the
code, and the card can compare it with `Date.now()`.

**Still to do:** measure the difference between the card's clock and the server's
clock, and repeat on a real purchase.

## Check V5: does a timed check end by itself?

**Date:** 2026-12-19, simulator.

**Code used:**

```js
const EXPIRES_AT = 1797684950810; // about one minute ahead when pasted
const beforeTransaction = async (authorization) => {
  const ok = Date.now() < EXPIRES_AT;
  console.log("decision", ok, Date.now(), EXPIRES_AT);
  return ok;
};
const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};
```

**Result:**

| Run | Card clock (UTC) | Against the end time | Log | `authorizationApproved` | Hook that ran next |
| --- | --- | --- | --- | --- | --- |
| Before | 12:54:50.217 | 60.6 seconds before | `decision true` | `true` | `afterTransaction` |
| After | 12:56:43.349 | 52.5 seconds after | `decision false` | `false` | `afterDecline` |

The code was not changed between the two runs.

**What it means for the build:** a timed document needs one upload. The server
keeps no timers and undoes nothing.

**Still to do:** repeat with the real template, where a default sits underneath,
and on a real purchase.

## Check V1 and V2, re-run with the validate scripts

**Date:** 2026-12-19, Investec Online card code simulator.

**Code or steps used:**

```text
pnpm validate:v1          (printed the code; pasted into the simulator)
# ran a simulated purchase, copied the execution view
pbpaste | pnpm validate:v1 -
pnpm validate:v2 1797690597517 1797690594984
```

**Result:**
The script dug the authorization object out of the simulator's execution view
and masked it: `centsAmount` is the string "10000" and
`merchant.category.code` is the string "5462" — the same shape as the first V1
entry. The card's `Date.now()` was 1797690597517, which is 2533 ms after the
purchase's own `dateTime`.

**What it means for the build:** the field paths `read()` depends on are stable
across runs, and `scripts/validate` now reproduces V1 and V2 without hand
copying. The card clock stays within a few seconds of the purchase time, so a
small margin is enough when writing end times.

**Still to do:** nothing for V1 and V2. The first V2 entry's "measure the
difference" is answered by this run (2533 ms); repeating on a real purchase
remains open.

## Check V6: rate limits and token lifetime on repeated uploads

**Date:** 2026-12-19, real card, run by the author with `pnpm validate:v6`.

**Code or steps used:**
`pnpm validate:v6` — the same default document plus the same compiled code is
saved, published and read back ten times, one upload per minute.

**Result:**
All ten uploads succeeded. No rate limit, quota error or refusal was returned,
and no upload failed. The run took 9.9 minutes
(2026-12-19T18:30:13Z to 2026-12-19T18:40:03Z).

**What it means for the build:**
One upload per minute is safe against the live API, and nothing was throttled.
The token stays valid across the run, so there is no need to refresh it between
uploads within a few minutes.

**Still to do:** the true rate limit is unknown — ten per ten minutes caused no
refusal, so the limit, if any, is higher. Not tested: a burst of back-to-back
uploads, and token lifetime over hours.

## Check V3: the first live upload, and what the card runs afterwards

**Date:** 2026-12-19, real card, run by the author.

**Code or steps used:**
`pnpm start` with `DIT_INVESTEC_MODE=live`, `pnpm seed-default` to save the
default document (under R800 at groceries), then the simulator:
`pnpm sim pair <code>`, `pnpm sim upload default`, `pnpm sim status`.

**Result:**
The upload answered `uploaded`, with the card reporting `program: default` and
`defaultCurrent: true`. Reading the card again a minute later gave the same
answer, so the code stayed on the card and the read-back matched.

**What it means for the build:**
The whole path works against the real card: a paired device, a signed request,
a compiled program, the save, the publish and the read-back. The server's idea
of what the card is running agrees with the card itself.

**Still to do:** how long a real purchase follows the new code is not measured
here. The card checks its own clock, so nothing is undone later (RULES.md R5),
but the delay between publish and a purchase using the new code is unknown.

## Check V3 (part two): the uploaded code governs purchases in the IDE

**Date:** 2026-12-19, real card, run by the author in the Investec IDE.

**Code or steps used:**
The default document (under R800 at groceries) was uploaded with the simulator,
then `pnpm sim show` printed the compiled program, which was pasted into the
Investec IDE. Two purchases were simulated against it.

**Result:**
A purchase of 81000 cents was declined: `authorizationApproved` was false on
`beforeTransaction` and `afterDecline` ran. A purchase under the limit was
approved: `authorizationApproved` was true and `afterTransaction` ran.

**What it means for the build:**
The program the server wrote is the program the card runs, and the amount check
works at the real boundary. Nothing else had to be undone afterwards.

**Still to do:** the shop condition was not tested in the IDE — only the amount.
A purchase at a non-grocery merchant under the limit should also be declined.

## Things that went wrong, and why

- **First expiry test declined straight away.** The end time was left at the
  placeholder `0`, so every time was "after" it. The log showed it: the last
  number in `decision false 1797684700810 0` is the end time. Always log the
  values being compared.
- **`authorizationApproved` was `null` in the first outputs.** Those came from a
  view that shows one execution. The full simulation output, with
  `beforeTransaction`, `afterTransaction` and `afterDecline` sections, reports
  `true` or `false` correctly.

## Observations, not yet understood

- `beforeTransaction` took 971 ms and 367 ms in the simulator. Real timings are unknown.
- Every execution reports `smsCount`, `emailCount` and `pushNotificationCount`,
  all 0. What they count has not been looked into. Version 1 sends nothing from
  card code, so this does not affect the build.

## Not yet checked

| Check | Question |
| --- | --- |
| V3 | How long after an upload does a real purchase follow the new code? The first live upload and its read-back are recorded above. |
| V4 | Does reading the published code back return exactly what was saved? |
| V6 | Are there rate limits on save and publish? How long does a token last? |
| V7 | How long does watch to phone to server take? Does it work with the phone screen off? |
| V8 | Can the phone, on mobile data, reach the home server through Tunneld? |
| V9 | Do card charges made without the card present reach card code? |
| Extra | Does switching the card's programmable feature off through the API work? (For "Remove code".) |

## Template for a new entry

Copy this block, fill it in, and put it above "Things that went wrong".

```text
## Check <number>: <the question>

**Date:** <YYYY-MM-DD>, <simulator | real card | device>.

**Code or steps used:**
<the exact code or commands>

**Result:**
<the output, with account numbers, card ids, keys and tokens masked>

**What it means for the build:**
<one to three plain sentences>

**Still to do:**
<what this did not prove, or "nothing">
```
