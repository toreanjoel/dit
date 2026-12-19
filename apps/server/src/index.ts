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
import { SAMPLE_PURCHASES } from "./upload.js";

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
 * Build the server: the database, the admin session store, and the two library
 * routes this task provides.
 *
 * `GET /admin/library` returns the newest saved revision. `PUT /admin/library`
 * validates and saves a new revision. Saving never uploads (RULES.md R10).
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