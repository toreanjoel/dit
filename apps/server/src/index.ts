import Fastify, { type FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import { readConfig, type Config } from "./config.js";
import { openDatabase } from "./db.js";
import { readLibrary, saveLibrary, LibraryRejected } from "./library.js";
import { login, logout, tokenFromCookie, isValidSession } from "./auth.js";
import { registerDeviceRoutes } from "./device-routes.js";
import { createCardApi, type CardApi } from "@dit/investec";
import { Library } from "@dit/schema";
import { compile, evaluate, type UploadTarget } from "@dit/compiler";
import { SAMPLE_PURCHASES, upload, StaleRevision } from "./upload.js";
import { createPairingCode, listDevices, revokeDevice } from "./pairing.js";
import { createConfirmToken, consumeConfirmToken } from "./confirm.js";

/** Everything a running server exposes, so tests can close it again. */
export interface Server {
  /** The Fastify instance. */
  app: FastifyInstance;
  /** The database handle. */
  db: Database.Database;
  /** The configuration the server started with. */
  config: Config;
  /** Stop the server. */
  stop: () => Promise<void>;
}

/**
 * Build the server: the database, the admin session store, and the admin
 * routes the documents page drives (SPEC section 8).
 *
 * `GET /admin/library` returns the newest saved revision. `PUT /admin/library`
 * validates and saves a new revision. Saving never uploads (RULES.md R10).
 * Upload, preview, simulate, pairing, devices and audit sit alongside them.
 *
 * @param config - the configuration to run with. Defaults to the environment.
 * @returns the server, not yet listening.
 * @throws when the configuration breaks a rule (see `readConfig`).
 */
export async function createServer(
  config: Config = readConfig(),
  options: { api?: CardApi } = {},
): Promise<Server> {
  const db = openDatabase(config.dataDir);
  const sessions = new Map<string, number>();
  const app = Fastify({ logger: false });

  app.addHook("onClose", async () => {
    db.close();
  });

  const api = options.api ?? (await createCardApi(config.mode));
  registerDeviceRoutes(app, { db, api, now: () => Date.now(), statusCache: new Map() });

  app.get("/admin/library", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    const stored = readLibrary(db);
    if (!stored) return { revision: 0, savedAt: null, library: null };
    return { revision: stored.revision, savedAt: stored.savedAt, library: stored.library };
  });

  app.put<{ Body: unknown }>("/admin/library", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    try {
      const { revision, savedAt } = saveLibrary(db, request.body);
      return { revision, savedAt };
    } catch (error) {
      if (error instanceof LibraryRejected) {
        return reply.code(400).send({ error: "invalid_library", detail: error.message });
      }
      throw error;
    }
  });

  app.post<{ Body: { library?: unknown; target?: { kind?: string; id?: string } } }>(
    "/admin/preview",
    async (request, reply) => {
      if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
        return reply.code(401).send({ error: "not_signed_in" });
      }
      const parsed = Library.safeParse(request.body?.library);
      if (!parsed.success) {
        const first = parsed.error.issues[0]!;
        return reply.code(400).send({ error: "invalid_library", detail: first.message });
      }
      if (parsed.data.default === null) {
        return reply.code(400).send({ error: "no_default", detail: "a default document is required" });
      }
      const targetRaw = request.body?.target;
      const target: UploadTarget =
        targetRaw?.kind === "custom" && typeof targetRaw.id === "string"
          ? { kind: "custom", id: targetRaw.id }
          : { kind: "default" };
      try {
        const { code, hash } = compile(parsed.data, target, Date.now());
        const results = SAMPLE_PURCHASES.map((purchase) => ({
          cents: purchase.cents,
          mcc: purchase.mcc,
          approved: evaluate(code, purchase, Date.now()),
        }));
        return { code, hash, results };
      } catch (error) {
        return reply.code(400).send({ error: "compile_failed", detail: (error as Error).message });
      }
    },
  );

  app.get("/admin/audit", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    const rows = db
      .prepare("SELECT at, actor, target, result, code_hash FROM audit ORDER BY id DESC LIMIT 100")
      .all() as { at: string; actor: string; target: string; result: string; code_hash: string | null }[];
    return rows;
  });

  /** Uploads run one at a time, as everywhere else (SPEC section 4). */
  let uploadChain: Promise<unknown> = Promise.resolve();

  app.post<{ Body: { target?: { kind?: string; id?: string }; confirmToken?: string } }>(
    "/admin/upload",
    async (request, reply) => {
      if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
        return reply.code(401).send({ error: "not_signed_in" });
      }
      const stored = readLibrary(db);
      if (!stored) return reply.code(409).send({ error: "no_library" });
      const kind = request.body?.target?.kind;
      if (kind !== "default" && kind !== "custom" && kind !== "open") {
        return reply.code(400).send({ error: "bad_target" });
      }
      // The end time of a timed document is written by the upload pipeline
      // itself (RULES.md R5), so the route never passes an expiresAt.
      const target: UploadTarget =
        kind === "custom"
          ? { kind: "custom", id: request.body?.target?.id ?? "" }
          : kind === "open"
            ? { kind: "open" }
            : { kind: "default" };
      // Removing the code is a two-step action (SPEC section 8): the first
      // call answers with a confirm token, the second confirms it.
      if (kind === "open" && request.body?.confirmToken === undefined) {
        return { result: "needs_confirm", confirm: createConfirmToken(db, Date.now()) };
      }
      if (kind === "open" && !consumeConfirmToken(db, request.body!.confirmToken!, Date.now())) {
        return reply.code(409).send({ error: "confirm_failed" });
      }
      const run = uploadChain.then(async () => {
        const fresh = readLibrary(db);
        if (!fresh) throw new Error("library disappeared");
        return upload(fresh.library, fresh.revision, target, {
          db,
          api,
          actor: "owner",
          now: () => Date.now(),
        });
      });
      uploadChain = run.catch(() => undefined);
      try {
        return await run;
      } catch (error) {
        if (error instanceof StaleRevision) {
          return reply.code(409).send({ error: "stale_revision", detail: error.message });
        }
        throw error;
      }
    },
  );

  app.post("/admin/pairing-codes", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    const created = createPairingCode(db, Date.now());
    return { code: created.code, expiresAt: created.expiresAt };
  });

  app.get("/admin/devices", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    return listDevices(db);
  });

  app.delete<{ Params: { id: string } }>("/admin/devices/:id", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    return { revoked: revokeDevice(db, request.params.id, Date.now()) };
  });

  app.post<{
    Body: { library?: unknown; target?: { kind?: string; id?: string }; purchase?: { cents?: number; mcc?: number } };
  }>("/admin/simulate", async (request, reply) => {
    if (!isValidSession(sessions, tokenFromCookie(request.headers.cookie))) {
      return reply.code(401).send({ error: "not_signed_in" });
    }
    const parsed = Library.safeParse(request.body?.library);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_library" });
    if (parsed.data.default === null) return reply.code(400).send({ error: "no_default" });
    const targetRaw = request.body?.target;
    const target: UploadTarget =
      targetRaw?.kind === "custom" && typeof targetRaw.id === "string"
        ? { kind: "custom", id: targetRaw.id }
        : { kind: "default" };
    const purchase = request.body?.purchase;
    if (typeof purchase?.cents !== "number" || typeof purchase?.mcc !== "number") {
      return reply.code(400).send({ error: "bad_purchase" });
    }
    try {
      const { code } = compile(parsed.data, target, Date.now());
      const result = await api.simulate(code, {
        amountCents: purchase.cents,
        merchantCategoryCode: String(purchase.mcc),
      });
      return { result };
    } catch (error) {
      return reply.code(400).send({ error: "compile_failed", detail: (error as Error).message });
    }
  });

  app.post("/admin/login", async (request, reply) => {
    const body = request.body as { password?: string } | undefined;
    const session = login(config, body?.password ?? "");
    if (!session) return reply.code(401).send({ error: "wrong_password" });
    sessions.set(session.token, session.expiresAt);
    return reply
      .header(
        "set-cookie",
        `dit_admin=${session.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${
          Math.floor((session.expiresAt - Date.now()) / 1000)
        }`,
      )
      .send({ ok: true });
  });

  app.post("/admin/logout", async (request) => {
    logout(sessions, tokenFromCookie(request.headers.cookie));
    return { ok: true };
  });

  return {
    app,
    db,
    config,
    stop: async () => {
      await app.close();
    },
  };
}