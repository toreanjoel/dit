import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCardApi, type CardApi } from "@dit/investec";
import { readConfig } from "../src/config.js";
import { createServer } from "../src/index.js";
import { readLibrary, saveLibrary } from "../src/library.js";
import { documentsAllow, upload } from "../src/upload.js";
import { createPairingCode, pairDevice } from "../src/pairing.js";
import { newNonce, signRequest } from "../src/signing.js";

/** A library with a default and one untimed custom document. */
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

let dir: string;
let dataDir: string;
let now: number;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dit-upload-"));
  dataDir = join(dir, "data");
  now = Date.UTC(2026, 11, 19, 12, 0, 0);
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the three rules", () => {
  it("refuses every upload with no default", async () => {
    const api = await createCardApi("mock");
    const db = (await createServer({ ...readConfig({ DIT_DATA_DIR: dataDir } as NodeJS.ProcessEnv), mode: "mock" }, { api })).db;
    const noDefault = { ...LIBRARY, default: null };
    saveLibrary(db, noDefault);
    const stored = readLibrary(db)!;

    const answer = await upload(stored.library, stored.revision, { kind: "default" }, {
      db,
      api,
      actor: "test",
      now: () => now,
    });
    expect(answer).toEqual({ result: "no_default" });
    db.close();
  });

  it("a custom document only adds to the default", async () => {
    const api = await createCardApi("mock");
    const server = await createServer({ ...readConfig({ DIT_DATA_DIR: join(dir, "adds") } as NodeJS.ProcessEnv) }, { api });
    const db = server.db;
    saveLibrary(db, LIBRARY);
    const stored = readLibrary(db)!;

    // A purchase the default allows stays allowed with the custom on the card.
    const answer = await upload(stored.library, stored.revision, { kind: "custom", id: "takeaways" }, {
      db,
      api,
      actor: "test",
      now: () => now,
    });
    expect(answer.result).toBe("uploaded");
    expect((answer as { status: { program: string } }).status.program).toBe("custom");

    // The custom adds: 45000c is above the default limit but inside the custom.
    expect(documentsAllow(stored.library, { kind: "custom", id: "takeaways", expiresAt: now + 30 * 60_000 }, { cents: 45000, mcc: 5812 }, now)).toBe(true);
    expect(documentsAllow(stored.library, { kind: "default" }, { cents: 45000, mcc: 5812 }, now)).toBe(false);
    await server.stop();
  });

  it("a timed document's end time is written by the server", async () => {
    const api = await createCardApi("mock");
    const server = await createServer({ ...readConfig({ DIT_DATA_DIR: join(dir, "timed") } as NodeJS.ProcessEnv) }, { api });
    saveLibrary(server.db, LIBRARY);
    const stored = readLibrary(server.db)!;
    const answer = await upload(stored.library, stored.revision, { kind: "custom", id: "takeaways" }, {
      db: server.db,
      api,
      actor: "test",
      now: () => now,
    });
    expect(answer.result).toBe("uploaded");
    const status = (answer as { status: { custom?: { expiresAt: number | null } } }).status;
    expect(status.custom?.expiresAt).toBe(now + 30 * 60_000);
    await server.stop();
  });
});

describe("result codes", () => {
  it("names an unknown document", async () => {
    const api = await createCardApi("mock");
    const server = await createServer({ ...readConfig({ DIT_DATA_DIR: join(dir, "unknown") } as NodeJS.ProcessEnv) }, { api });
    saveLibrary(server.db, LIBRARY);
    const stored = readLibrary(server.db)!;
    const answer = await upload(stored.library, stored.revision, { kind: "custom", id: "nope" }, {
      db: server.db,
      api,
      actor: "test",
      now: () => now,
    });
    expect(answer).toEqual({ result: "unknown_document", id: "nope" });
    await server.stop();
  });

  it("answers failed when the published code does not match", async () => {
    const inner = await createCardApi("mock");
    const lying: CardApi = {
      ...inner,
      getPublishedCode: async () => ["// code Dit did not write"],
    };
    const server = await createServer({ ...readConfig({ DIT_DATA_DIR: join(dir, "mismatch") } as NodeJS.ProcessEnv) }, { api: lying });
    saveLibrary(server.db, LIBRARY);
    const stored = readLibrary(server.db)!;
    const answer = await upload(stored.library, stored.revision, { kind: "default" }, {
      db: server.db,
      api: lying,
      actor: "test",
      now: () => now,
    });
    expect(answer.result).toBe("failed");
    expect((answer as { error: { code: string } }).error.code).toBe("readback_mismatch");
    await server.stop();
  });

  it("writes an audit row for every upload", async () => {
    const api = await createCardApi("mock");
    const server = await createServer({ ...readConfig({ DIT_DATA_DIR: join(dir, "audit") } as NodeJS.ProcessEnv) }, { api });
    saveLibrary(server.db, LIBRARY);
    const stored = readLibrary(server.db)!;
    await upload(stored.library, stored.revision, { kind: "default" }, {
      db: server.db,
      api,
      actor: "test",
      now: () => now,
    });
    const rows = server.db.prepare("SELECT result FROM audit").all() as { result: string }[];
    expect(rows.map((row) => row.result)).toContain("uploaded");
    await server.stop();
  });
});

describe("device routes", () => {
  let config: ReturnType<typeof readConfig>;

  beforeAll(() => {
    config = { ...readConfig({ DIT_DATA_DIR: join(dir, "routes") } as NodeJS.ProcessEnv) };
  });

  /** Sign a request the way a paired device does (docs/SPEC.md section 7). */
  function signed(db: Parameters<typeof pairDevice>[0], method: string, path: string, body: string) {
    const { code } = createPairingCode(db, Date.now());
    const device = pairDevice(db, code, "test", Date.now())!;
    const timestamp = String(Date.now());
    const nonce = newNonce();
    return {
      "x-dit-device": device.id,
      "x-dit-timestamp": timestamp,
      "x-dit-nonce": nonce,
      "x-dit-signature": signRequest(device.secret, method, path, timestamp, nonce, body),
    };
  }

  it("lists documents, resolves a code and reports status", async () => {
    const api = await createCardApi("mock");
    const server = await createServer(config, { api });
    saveLibrary(server.db, LIBRARY);

    const documents = await server.app.inject({
      method: "GET",
      url: "/v1/documents",
      headers: signed(server.db, "GET", "/v1/documents", ""),
    });
    expect(documents.statusCode).toBe(200);
    expect((documents.json() as { documents: { id: string }[] }).documents[0].id).toBe("takeaways");

    const resolved = await server.app.inject({
      method: "POST",
      url: "/v1/resolve",
      payload: { code: "...--" },
      headers: signed(server.db, "POST", "/v1/resolve", JSON.stringify({ code: "...--" })),
    });
    expect((resolved.json() as { match: { name: string } }).match.name).toBe("Takeaways");

    const noMatch = await server.app.inject({
      method: "POST",
      url: "/v1/resolve",
      payload: { code: "-.-.-" },
      headers: signed(server.db, "POST", "/v1/resolve", JSON.stringify({ code: "-.-.-" })),
    });
    expect((noMatch.json() as { match: unknown }).match).toBeNull();

    const uploaded = await server.app.inject({
      method: "POST",
      url: "/v1/upload",
      payload: { revision: 1, target: { kind: "default" } },
      headers: signed(
        server.db,
        "POST",
        "/v1/upload",
        JSON.stringify({ revision: 1, target: { kind: "default" } }),
      ),
    });
    expect((uploaded.json() as { result: string }).result).toBe("uploaded");

    const status = await server.app.inject({
      method: "GET",
      url: "/v1/status",
      headers: signed(server.db, "GET", "/v1/status", ""),
    });
    expect((status.json() as { program: string }).program).toBe("default");
    await server.stop();
  });

  it("refuses a stale revision and says so", async () => {
    const api = await createCardApi("mock");
    const server = await createServer(config, { api });
    saveLibrary(server.db, LIBRARY);
    const answer = await server.app.inject({
      method: "POST",
      url: "/v1/upload",
      payload: { revision: 99, target: { kind: "default" } },
      headers: signed(
        server.db,
        "POST",
        "/v1/upload",
        JSON.stringify({ revision: 99, target: { kind: "default" } }),
      ),
    });
    expect((answer.json() as { result: string }).result).toBe("stale");
    await server.stop();
  });
});