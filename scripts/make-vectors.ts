import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signRequest } from "../apps/server/src/signing.js";

/**
 * Write `testdata/signing-vectors.json`, the signatures the TypeScript and the
 * Android build are both checked against (docs/SPEC.md section 15, task 9).
 *
 * The secrets here are fake. Regenerate with `pnpm make-vectors`.
 */
const SECRET = "c2lnbmluZy12ZWN0b3Itc2VjcmV0LW5vdC1yZWFs";

/** The requests the vectors cover. */
const CASES = [
  {
    method: "POST",
    path: "/v1/upload",
    timestamp: "1797681724000",
    nonce: "dmVjdG9yLW5vbmNlLTE",
    body: '{"requestId":"r1","revision":1,"target":{"kind":"default"}}',
  },
  {
    method: "GET",
    path: "/v1/status",
    timestamp: "1797681724000",
    nonce: "dmVjdG9yLW5vbmNlLTI",
    body: "",
  },
  {
    method: "POST",
    path: "/v1/resolve",
    timestamp: "1797681784000",
    nonce: "dmVjdG9yLW5vbmNlLTM",
    body: '{"code":"...--"}',
  },
];

const vectors = CASES.map((entry) => ({
  ...entry,
  secret: SECRET,
  expected: signRequest(SECRET, entry.method, entry.path, entry.timestamp, entry.nonce, entry.body),
}));

const target = join(process.cwd(), "testdata", "signing-vectors.json");
mkdirSync(join(process.cwd(), "testdata"), { recursive: true });
writeFileSync(target, `${JSON.stringify(vectors, null, 2)}\n`);
console.log(`Wrote ${vectors.length} signing vectors to ${target}`);