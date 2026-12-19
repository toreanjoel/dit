import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createCardApi } from "@dit/investec";
import { readConfig } from "../src/config.js";
import { createServer, type Server } from "../src/index.js";
import { saveLibrary } from "../src/library.js";
import { createPairingCode } from "../src/pairing.js";
import { newNonce, signRequest } from "../src/signing.js";

/**
 * The end-to-end test for task 10: a server on a real port, a paired device,
 * and the whole path — pair, resolve, upload, status — over HTTP, against the
 * mock card. No test here touches the network outside this machine.
 */
let dir: string;
let server: Server;
let base: string;
let deviceId: string;
let secret: string;

const LIBRARY = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 20000 }] }],
  },
  customs: [
    {
      id: "takeaways",
      kind: "custom",
      name: "Takeaways",
      code: "...--",
      minutes: 30,
      clauses: [{ conditions: [{ type: "amount", op: "up_to", cents: 50000 }] }],
    },
  ],
};

/** Send a signed request, the way the simulator does. */
async function call(method: string, path: string, body?: unknown): Promise<Response> {
  const text = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = newNonce();
  return fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-dit-device": deviceId,
      "x-dit-timestamp": timestamp,
      "x-dit-nonce": nonce,
      "x-dit-signature": signRequest(secret, method, path, timestamp, nonce, text),
    },
    body: text.length > 0 ? text : undefined,
  });
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "dit-e2e-"));
  const config = readConfig({
    DIT_DATA_DIR: join(dir, "data"),
    DIT_BIND_HOST: "127.0.0.1",
    DIT_PORT: "0",
  } as NodeJS.ProcessEnv);
  server = await createServer(config, { api: await createCardApi("mock") });
  saveLibrary(server.db, LIBRARY);
  await server.app.listen({ host: "127.0.0.1", port: 0 });
  base = `http://127.0.0.1:${(server.app.server.address() as AddressInfo).port}`;

  const db = server.db;
  const { code } = createPairingCode(db, Date.now());
  const pairAnswer = (
    await (
      await fetch(`${base}/v1/pair`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pairingCode: code, deviceName: "test device" }),
      })
    ).json()
  ) as { deviceId: string; secret: string };
  deviceId = pairAnswer.deviceId;
  secret = pairAnswer.secret;
});

afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe("end to end", () => {
  it("pairs, resolves, uploads and reads the card back", async () => {
    // The device is paired: an unsigned request is refused.
    const unsigned = await fetch(`${base}/v1/status`);
    expect(unsigned.status).toBe(401);

    // The code resolves to the document.
    const resolved = (await (await call("POST", "/v1/resolve", { code: "...--" })).json()) as {
      match: { name: string; minutes: number | null } | null;
    };
    expect(resolved.match?.name).toBe("Takeaways");

    // Upload that document.
    const documents = (await (await call("GET", "/v1/documents")).json()) as { revision: number };
    const uploaded = (
      await (
        await call("POST", "/v1/upload", {
          requestId: `e2e-${Date.now()}`,
          revision: documents.revision,
          target: { kind: "custom", id: "takeaways" },
        })
      ).json()
    ) as { result: string; status: { program: string; custom?: { expiresAt: number | null } } };
    expect(uploaded.result).toBe("uploaded");
    expect(uploaded.status.program).toBe("custom");

    // Status reads it back.
    const status = (await (await call("GET", "/v1/status")).json()) as { program: string };
    expect(status.program).toBe("custom");
  });

  it("uploads nothing twice for the same requestId", async () => {
    const requestId = `once-${Date.now()}`;
    const body = { requestId, revision: 1, target: { kind: "default" } };
    const first = (await (await call("POST", "/v1/upload", body)).json()) as { result: string };
    const rowsBefore = (server.db.prepare("SELECT COUNT(*) AS n FROM audit").get() as { n: number }).n;
    const second = (await (await call("POST", "/v1/upload", body)).json()) as { result: string };
    const rowsAfter = (server.db.prepare("SELECT COUNT(*) AS n FROM audit").get() as { n: number }).n;

    expect(first.result).toBe("uploaded");
    expect(second).toEqual(first);
    expect(rowsAfter).toBe(rowsBefore);
  });

  it("refuses a replayed nonce", async () => {
    const timestamp = String(Date.now());
    const nonce = newNonce();
    const path = "/v1/status";
    const headers = {
      "content-type": "application/json",
      "x-dit-device": deviceId,
      "x-dit-timestamp": timestamp,
      "x-dit-nonce": nonce,
      "x-dit-signature": signRequest(secret, "GET", path, timestamp, nonce, ""),
    };
    expect((await fetch(`${base}${path}`, { headers })).status).toBe(200);
    expect((await fetch(`${base}${path}`, { headers })).status).toBe(401);
  });
});