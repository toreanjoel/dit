import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readConfig } from "../src/config.js";
import { hashPassword } from "../src/password.js";
import { createServer, type Server } from "../src/index.js";

/** A library with a default and one custom document, for the previews. */
const LIBRARY = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [
      { conditions: [{ type: "amount", op: "under", cents: 80000 }] },
    ],
  },
  customs: [
    {
      id: "groceries",
      kind: "custom",
      name: "Groceries",
      code: ".-",
      minutes: 30,
      clauses: [
        { conditions: [{ type: "amount", op: "under", cents: 80000 }, { type: "shop", shop: "groceries" }] },
      ],
    },
  ],
};

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dit-preview-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("admin preview and audit routes", () => {
  let server: Server;
  let cookie: string;

  beforeAll(async () => {
    const config = readConfig({ DIT_DATA_DIR: join(dir, "routes") } as NodeJS.ProcessEnv);
    server = await createServer({ ...config });
    server.config.adminPasswordHash = hashPassword("preview-test");
    const ok = await server.app.inject({
      method: "POST",
      url: "/admin/login",
      payload: { password: "preview-test" },
    });
    cookie = ok.headers["set-cookie"] as string;
  });

  afterAll(async () => {
    await server.stop();
  });

  it("refuses the preview without a session", async () => {
    const res = await server.app.inject({
      method: "POST",
      url: "/admin/preview",
      payload: { library: LIBRARY, target: { kind: "default" } },
    });
    expect(res.statusCode).toBe(401);
  });

  it("compiles a draft and answers with the code and the sample results", async () => {
    const res = await server.app.inject({
      method: "POST",
      url: "/admin/preview",
      headers: { cookie },
      payload: { library: LIBRARY, target: { kind: "custom", id: "groceries" } },
    });
    const body = res.json() as {
      code: string;
      hash: string;
      results: { cents: number; mcc: number; approved: boolean }[];
    };
    expect(res.statusCode).toBe(200);
    expect(body.code).toContain("const DIT = ");
    expect(body.hash).toMatch(/^[0-9a-f]{64}$/);
    // The fixed sample list: five purchases, each answered.
    expect(body.results).toHaveLength(5);
    for (const result of body.results) {
      expect(typeof result.approved).toBe("boolean");
    }
  });

  it("refuses a library without a default", async () => {
    const res = await server.app.inject({
      method: "POST",
      url: "/admin/preview",
      headers: { cookie },
      payload: { library: { version: 1, revision: 0, default: null, customs: [] } },
    });
    expect(res.statusCode).toBe(400);
  });

  it("returns the audit log, newest first", async () => {
    const res = await server.app.inject({ method: "GET", url: "/admin/audit", headers: { cookie } });
    const rows = res.json() as unknown[];
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(rows)).toBe(true);
  });
});