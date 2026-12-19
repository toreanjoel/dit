import type { FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import { compile, type UploadTarget } from "@dit/compiler";
import type { CardApi } from "@dit/investec";
import type { Library } from "@dit/schema";
import { readLibrary, type StoredLibrary } from "./library.js";
import { statusCached, type CardStatus } from "./status.js";
import { upload } from "./upload.js";

/** What the device routes need. */
export interface DeviceDeps {
  db: Database.Database;
  api: CardApi;
  now: () => number;
  /** The in-memory status cache, held by the server for its lifetime. */
  statusCache: Map<string, CacheEntry>;
}

/** One cached status answer. */
interface CacheEntry {
  status: CardStatus;
  expiresAt: number;
}

/**
 * Register the device routes: upload, status, resolve and documents.
 *
 * Request signing and pairing arrive in task 9, so until then these routes are
 * reachable only on the private network and are not exposed anywhere.
 *
 * Uploads run one at a time (docs/SPEC.md section 7): a chain of promises
 * serialises them without a queue, a timer or a retry (RULES.md R6).
 *
 * @param app - the Fastify instance.
 * @param deps - the database, the Investec client and the clock.
 */
export function registerDeviceRoutes(app: FastifyInstance, deps: DeviceDeps): void {
  let chain: Promise<unknown> = Promise.resolve();

  const current = (): StoredLibrary | undefined => readLibrary(deps.db);

  app.get("/v1/documents", async () => {
    const stored = current();
    if (!stored) return { revision: 0, documents: [] };
    return {
      revision: stored.revision,
      documents: stored.library.customs.map((doc) => ({
        id: doc.id,
        kind: doc.kind,
        name: doc.name,
        code: doc.code ?? null,
        minutes: doc.minutes ?? null,
      })),
    };
  });

  app.post<{ Body: { code?: string } }>("/v1/resolve", async (request, reply) => {
    const stored = current();
    const code = request.body?.code;
    if (!stored || typeof code !== "string") return reply.code(400).send({ error: "bad_request" });
    const doc = stored.library.customs.find((entry) => entry.code === code);
    if (!doc) return { match: null };
    return {
      match: {
        id: doc.id,
        kind: doc.kind,
        name: doc.name,
        minutes: doc.minutes ?? null,
        revision: stored.revision,
      },
    };
  });

  app.get("/v1/status", async () => {
    const stored = current();
    if (!stored) return { program: "foreign", defaultCurrent: false, checkedAt: deps.now() };
    return statusCached(deps.api, stored.library, deps.statusCache, deps.now());
  });

  app.post<{ Body: { revision?: number; target?: UploadTarget } }>("/v1/upload", async (request, reply) => {
    const stored = current();
    if (!stored) return reply.code(409).send({ error: "no_library" });
    const revision = request.body?.revision;
    const target = request.body?.target;
    if (typeof revision !== "number" || target === undefined || target === null) {
      return reply.code(400).send({ error: "bad_request" });
    }

    // One upload at a time: wait for the previous one before starting.
    const run = chain.then(async () => {
      const fresh = current();
      if (!fresh) return reply.code(409).send({ error: "no_library" });
      try {
        return await upload(fresh.library, revision, target, {
          db: deps.db,
          api: deps.api,
          actor: "device",
          now: deps.now,
        });
      } catch {
        return { result: "stale" as const, revision: fresh.revision };
      }
    });
    chain = run.catch(() => undefined);
    return run;
  });
}

/** Compile without saving, for a preview. Used by later tasks. */
export function compilePreview(library: Library, target: UploadTarget, now: number): string {
  return compile(library, target, now).code;
}