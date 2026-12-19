import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase, closeDatabase } from "../src/db.js";
import { readLibrary, saveLibrary, LibraryRejected } from "../src/library.js";
import { readConfig } from "../src/config.js";
import { hashPassword, checkPassword } from "../src/password.js";
import { createServer } from "../src/index.js";

/** A valid library for the tests to save and read back. */
const LIBRARY = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [
      { conditions: [{ type: "amount", op: "under", cents: 80000 }, { type: "shop", shop: "groceries" }] },
    ],
  },
  customs: [
    {
      id: "takeaways",
      kind: "custom",
      name: "Takeaways",
      code: "...--",
      minutes: 30,
      clauses: [{ conditions: [{ type: "amount", op: "under", cents: 20000 }] }],
    },
  ],
};

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dit-server-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("storage", () => {
  it("creates the file with owner-only permissions", () => {
    const dataDir = join(dir, "perms");
    const db = openDatabase(dataDir);
    const mode = statSync(join(dataDir, "dit.sqlite")).mode & 0o777;
    closeDatabase(db);
    expect(mode).toBe(0o600);
  });

  it("has every table from the spec", () => {
    const db = openDatabase(join(dir, "tables"));
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
        name: string;
      }[]
    ).map((row) => row.name);
    closeDatabase(db);
    for (const table of ["library", "devices", "pairing_codes", "nonces", "requests", "audit"]) {
      expect(names).toContain(table);
    }
  });
});

describe("library", () => {
  it("survives a restart", () => {
    const first = openDatabase(join(dir, "restart"));
    saveLibrary(first, LIBRARY);
    closeDatabase(first);

    const second = openDatabase(join(dir, "restart"));
    const stored = readLibrary(second);
    closeDatabase(second);

    expect(stored?.revision).toBe(1);
    expect(stored?.library.customs[0].name).toBe("Takeaways");
  });

  it("keeps every revision and returns the newest", () => {
    const db = openDatabase(join(dir, "revisions"));
    saveLibrary(db, LIBRARY);
    const edited = structuredClone(LIBRARY);
    edited.customs[0].name = "Takeaways and coffee";
    saveLibrary(db, edited);

    const stored = readLibrary(db);
    const count = (db.prepare("SELECT COUNT(*) AS n FROM library").get() as { n: number }).n;
    closeDatabase(db);

    expect(count).toBe(2);
    expect(stored?.revision).toBe(2);
    expect(stored?.library.customs[0].name).toBe("Takeaways and coffee");
  });

  it("refuses an invalid library and changes nothing", () => {
    const db = openDatabase(join(dir, "invalid"));
    saveLibrary(db, LIBRARY);

    const broken = structuredClone(LIBRARY);
    (broken.customs[0].clauses[0] as { conditions: unknown[] }).conditions.push(
      { type: "shop", shop: "fuel" },
      { type: "shop", shop: "transport" },
    );
    expect(() => saveLibrary(db, broken)).toThrow(LibraryRejected);

    const notAMoney = structuredClone(LIBRARY);
    (notAMoney.default.clauses[0] as { conditions: { cents?: number }[] }).conditions[0]
      .cents = 12.5;
    expect(() => saveLibrary(db, notAMoney)).toThrow(LibraryRejected);

    expect(readLibrary(db)?.revision).toBe(1);
    closeDatabase(db);
  });

  it("refuses a library with no id on a document", () => {
    const db = openDatabase(join(dir, "no-id"));
    const missing = { ...LIBRARY, customs: [{ ...LIBRARY.customs[0], id: "" }] };
    expect(() => saveLibrary(db, missing)).toThrow(LibraryRejected);
    closeDatabase(db);
  });
});

describe("configuration", () => {
  it("defaults to mock mode on loopback", () => {
    const config = readConfig({} as NodeJS.ProcessEnv);
    expect(config.mode).toBe("mock");
    expect(config.bindHost).toBe("127.0.0.1");
  });

  it("refuses to start in live mode bound to all interfaces", () => {
    expect(() =>
      readConfig({
        DIT_INVESTEC_MODE: "live",
        DIT_BIND_HOST: "0.0.0.0",
        INVESTEC_CLIENT_ID: "x",
        INVESTEC_CLIENT_SECRET: "y",
        INVESTEC_API_KEY: "z",
        DIT_ADMIN_PASSWORD_HASH: hashPassword("pw"),
      } as NodeJS.ProcessEnv),
    ).toThrow(/all interfaces/);
  });

  it("refuses to start in live mode with a missing credential", () => {
    expect(() =>
      readConfig({
        DIT_INVESTEC_MODE: "live",
        INVESTEC_CLIENT_ID: "x",
        DIT_ADMIN_PASSWORD_HASH: hashPassword("pw"),
      } as NodeJS.ProcessEnv),
    ).toThrow(/INVESTEC_CLIENT_SECRET is missing/);
  });

  it("refuses to start with no admin password hash", () => {
    expect(() =>
      readConfig({
        DIT_INVESTEC_MODE: "live",
        INVESTEC_CLIENT_ID: "x",
        INVESTEC_CLIENT_SECRET: "y",
        INVESTEC_API_KEY: "z",
      } as NodeJS.ProcessEnv),
    ).toThrow(/DIT_ADMIN_PASSWORD_HASH/);
  });
});

describe("admin password", () => {
  it("checks a password against its hash", () => {
    const hash = hashPassword("correct horse");
    expect(checkPassword("correct horse", hash)).toBe(true);
    expect(checkPassword("wrong", hash)).toBe(false);
  });

  it("refuses instead of throwing on a malformed hash", () => {
    expect(checkPassword("pw", "nonsense")).toBe(false);
    expect(checkPassword("pw", undefined)).toBe(false);
  });
});

describe("admin routes", () => {
  let config: ReturnType<typeof readConfig>;

  beforeAll(() => {
    config = readConfig({ DIT_DATA_DIR: join(dir, "routes") } as NodeJS.ProcessEnv);
  });

  it("refuses the library routes without a session", async () => {
    const server = await createServer({ ...config });
    const get = await server.app.inject({ method: "GET", url: "/admin/library" });
    const put = await server.app.inject({
      method: "PUT",
      url: "/admin/library",
      payload: LIBRARY,
    });
    await server.stop();
    expect(get.statusCode).toBe(401);
    expect(put.statusCode).toBe(401);
  });

  it("saves and reads the library after login", async () => {
    const server = await createServer({ ...config });
    const login = await server.app.inject({
      method: "POST",
      url: "/admin/login",
      payload: { password: "session-test" },
    });
    expect(login.statusCode).toBe(401);

    server.config.adminPasswordHash = hashPassword("session-test");
    const ok = await server.app.inject({
      method: "POST",
      url: "/admin/login",
      payload: { password: "session-test" },
    });
    const cookie = ok.headers["set-cookie"] as string;
    expect(ok.statusCode).toBe(200);

    const saved = await server.app.inject({
      method: "PUT",
      url: "/admin/library",
      headers: { cookie },
      payload: LIBRARY,
    });
    expect(saved.statusCode).toBe(200);
    expect((saved.json() as { revision: number }).revision).toBe(1);

    const read = await server.app.inject({ method: "GET", url: "/admin/library", headers: { cookie } });
    expect((read.json() as { revision: number }).revision).toBe(1);

    const bad = await server.app.inject({
      method: "PUT",
      url: "/admin/library",
      headers: { cookie },
      payload: { default: null, customs: [] },
    });
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { error: string }).error).toBe("invalid_library");

    await server.stop();
  });
});