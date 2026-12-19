import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeAll, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "../src/db.js";
import { createPairingCode, pairDevice } from "../src/pairing.js";
import {
  findRequestId,
  newNonce,
  signRequest,
  storeRequestId,
  verifyRequest,
  type SignatureHeaders,
} from "../src/signing.js";

let db: Database.Database;
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

beforeAll(() => {
  db = openDatabase(join(mkdtempSync(join(tmpdir(), "dit-sign-")), "sign.sqlite"));
});

/** A paired device to sign with. */
function paired(): { id: string; secret: string } {
  const { code } = createPairingCode(db, NOW);
  const device = pairDevice(db, code, "test watch", NOW);
  if (!device) throw new Error("pairing failed");
  return { id: device.id, secret: device.secret };
}

/** The headers a signed request carries. */
function headers(
  device: { id: string; secret: string },
  method: string,
  path: string,
  body: string,
  overrides: Partial<SignatureHeaders> = {},
  at = NOW,
): SignatureHeaders {
  const timestamp = String(at);
  const nonce = newNonce();
  return {
    deviceId: device.id,
    timestamp,
    nonce,
    signature: signRequest(device.secret, method, path, timestamp, nonce, body),
    ...overrides,
  };
}

describe("pairing", () => {
  it("exchanges a code once", () => {
    const { code } = createPairingCode(db, NOW);
    expect(pairDevice(db, code, "phone", NOW)).toBeDefined();
    expect(pairDevice(db, code, "phone again", NOW)).toBeUndefined();
  });

  it("refuses an expired code", () => {
    const { code } = createPairingCode(db, NOW - 6 * 60_000);
    expect(pairDevice(db, code, "phone", NOW)).toBeUndefined();
  });

  it("refuses an unknown code", () => {
    expect(pairDevice(db, "NOPE1234", "phone", NOW)).toBeUndefined();
  });
});

describe("signed requests", () => {
  it("accepts a correctly signed request", () => {
    const device = paired();
    expect(
      verifyRequest(
        db,
        () => ({ secret: device.secret }),
        headers(device, "POST", "/v1/upload", "{}"),
        "POST",
        "/v1/upload",
        "{}",
        NOW,
      ),
    ).toBeNull();
  });

  it("refuses a request with no headers", () => {
    expect(verifyRequest(db, () => undefined, undefined, "GET", "/v1/status", "", NOW)).toBe(
      "missing_headers",
    );
  });

  it("refuses an unknown device", () => {
    const device = paired();
    expect(
      verifyRequest(
        db,
        () => undefined,
        headers(device, "GET", "/v1/status", ""),
        "GET",
        "/v1/status",
        "",
        NOW,
      ),
    ).toBe("unknown_device");
  });

  it("refuses a replayed nonce", () => {
    const device = paired();
    const good = headers(device, "POST", "/v1/upload", "{}");
    const lookup = () => ({ secret: device.secret });
    expect(verifyRequest(db, lookup, good, "POST", "/v1/upload", "{}", NOW)).toBeNull();
    expect(verifyRequest(db, lookup, good, "POST", "/v1/upload", "{}", NOW)).toBe(
      "nonce_replayed",
    );
  });

  it("refuses a timestamp outside the window", () => {
    const device = paired();
    expect(
      verifyRequest(
        db,
        () => ({ secret: device.secret }),
        headers(device, "GET", "/v1/status", "", {}, NOW - 90_000),
        "GET",
        "/v1/status",
        "",
        NOW,
      ),
    ).toBe("timestamp_out_of_window");
  });

  it("refuses a bad signature", () => {
    const device = paired();
    expect(
      verifyRequest(
        db,
        () => ({ secret: device.secret }),
        headers({ id: device.id, secret: "c29tZS1vdGhlci1zZWNyZXQ" }, "GET", "/v1/status", ""),
        "GET",
        "/v1/status",
        "",
        NOW,
      ),
    ).toBe("bad_signature");
  });
});

describe("request ids", () => {
  it("stores an answer once and replays it", () => {
    const answer = { result: "uploaded" };
    storeRequestId(db, "req-1", answer, NOW);
    expect(findRequestId(db, "req-1")).toEqual(answer);
    expect(findRequestId(db, "req-2")).toBeUndefined();
  });
});

describe("signing vectors", () => {
  /** The vectors the Android build is checked against (task 15). */
  const vectors = JSON.parse(
    readFileSync(join(process.cwd(), "testdata", "signing-vectors.json"), "utf8"),
  ) as {
    method: string;
    path: string;
    timestamp: string;
    nonce: string;
    body: string;
    secret: string;
    expected: string;
  }[];

  it("agree with the vectors, byte for byte", () => {
    expect(vectors.length).toBeGreaterThan(0);
    for (const vector of vectors) {
      expect(
        signRequest(vector.secret, vector.method, vector.path, vector.timestamp, vector.nonce, vector.body),
      ).toBe(vector.expected);
    }
  });
});