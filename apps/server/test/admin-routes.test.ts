// The routes the documents page drives (docs/SPEC.md section 8, task 14):
// the upload flow with its two-step remove, the pairing codes, the devices
// list, the simulate endpoint and the audit log. All in mock mode (RULES.md
// R23: tests never touch the network).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readConfig } from "../src/config.js";
import { hashPassword } from "../src/password.js";
import { createServer } from "../src/index.js";

/** A valid library for the routes to save and upload. */
const LIBRARY = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [{ conditions: [{ type: "amount", op: "under", cents: 80000 }] }],
  },
  customs: [],
};

/** A library with no default yet, as a fresh install has after the first save. */
const NO_DEFAULT = { version: 1, revision: 0, default: null, customs: [] };

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dit-admin-routes-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/**
 * A signed-in server with a library saved, as the documents page has after
 * the sign-in and the first save.
 *
 * @param name - a folder name under the temporary directory.
 * @param library - the library to save, or `null` to save nothing.
 * @returns the server and the session cookie.
 */
async function signedIn(
  name: string,
  library: unknown = LIBRARY,
): Promise<{ server: Awaited<ReturnType<typeof createServer>>; cookie: string }> {
  const config = readConfig({ DIT_DATA_DIR: join(dir, name) } as NodeJS.ProcessEnv);
  const server = await createServer({ ...config });
  server.config.adminPasswordHash = hashPassword("route-test");
  const login = await server.app.inject({
    method: "POST",
    url: "/admin/login",
    payload: { password: "route-test" },
  });
  const cookie = login.headers["set-cookie"] as string;
  if (library !== null) {
    const saved = await server.app.inject({
      method: "PUT",
      url: "/admin/library",
      headers: { cookie },
      payload: library,
    });
    expect(saved.statusCode).toBe(200);
  }
  return { server, cookie };
}

describe("admin upload, pairing, simulate and audit routes", () => {
  it("refuses every one of them without a session", async () => {
    const { server } = await signedIn("no-session", null);
    const upload = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      payload: { target: { kind: "default" } },
    });
    const pairing = await server.app.inject({ method: "POST", url: "/admin/pairing-codes" });
    const devices = await server.app.inject({ method: "GET", url: "/admin/devices" });
    const simulate = await server.app.inject({
      method: "POST",
      url: "/admin/simulate",
      payload: { library: LIBRARY, purchase: { cents: 12000, mcc: 5411 } },
    });
    const audit = await server.app.inject({ method: "GET", url: "/admin/audit" });
    await server.stop();
    for (const response of [upload, pairing, devices, simulate, audit]) {
      expect(response.statusCode).toBe(401);
    }
  });

  it("uploads the default to the mock card", async () => {
    const { server, cookie } = await signedIn("upload-default");
    const response = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "default" } },
    });
    await server.stop();
    expect(response.json()).toMatchObject({ result: "uploaded" });
  });

  it("refuses an upload while no default is saved (RULES.md R3)", async () => {
    const { server, cookie } = await signedIn("no-default", NO_DEFAULT);
    const response = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "default" } },
    });
    await server.stop();
    expect(response.json()).toMatchObject({ result: "no_default" });
  });

  it("removes the code in two steps, and a replay is refused (RULES.md R21)", async () => {
    const { server, cookie } = await signedIn("remove-code");
    const first = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "open" } },
    });
    expect(first.json()).toMatchObject({ result: "needs_confirm" });
    const token = (first.json() as { confirm: { token: string } }).confirm.token;

    const second = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "open" }, confirmToken: token },
    });
    expect(second.json()).toMatchObject({ result: "uploaded" });

    const replay = await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "open" }, confirmToken: token },
    });
    expect(replay.statusCode).toBe(409);
    await server.stop();
  });

  it("issues a one-time pairing code and lists the devices", async () => {
    const { server, cookie } = await signedIn("pairing");
    const created = await server.app.inject({
      method: "POST",
      url: "/admin/pairing-codes",
      headers: { cookie },
    });
    const body = created.json() as { code: string; expiresAt: number };
    expect(body.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(body.expiresAt).toBeGreaterThan(Date.now());

    const devices = await server.app.inject({ method: "GET", url: "/admin/devices", headers: { cookie } });
    expect(devices.json()).toEqual([]);

    const revoke = await server.app.inject({
      method: "DELETE",
      url: "/admin/devices/unknown",
      headers: { cookie },
    });
    expect(revoke.json()).toMatchObject({ revoked: false });
    await server.stop();
  });

  it("runs a sample purchase through the mock card", async () => {
    const { server, cookie } = await signedIn("simulate");
    const response = await server.app.inject({
      method: "POST",
      url: "/admin/simulate",
      headers: { cookie },
      payload: { library: LIBRARY, target: { kind: "default" }, purchase: { cents: 12000, mcc: 5411 } },
    });
    expect(response.statusCode).toBe(200);
    const result = (response.json() as { result: { authorizationApproved: unknown }[] }).result;
    expect(result[0]!.authorizationApproved).toBe(true);

    const bad = await server.app.inject({
      method: "POST",
      url: "/admin/simulate",
      headers: { cookie },
      payload: { library: LIBRARY, purchase: { cents: "many", mcc: 5411 } },
    });
    expect(bad.statusCode).toBe(400);
    await server.stop();
  });

  it("reads the audit log, newest first", async () => {
    const { server, cookie } = await signedIn("audit");
    await server.app.inject({
      method: "POST",
      url: "/admin/upload",
      headers: { cookie },
      payload: { target: { kind: "default" } },
    });
    const response = await server.app.inject({ method: "GET", url: "/admin/audit", headers: { cookie } });
    await server.stop();
    const rows = response.json() as { result: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.result).toBe("uploaded");
  });
});