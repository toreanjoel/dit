import type { FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import { compile, type UploadTarget } from "@dit/compiler";
import type { CardApi } from "@dit/investec";
import type { Library } from "@dit/schema";
import { readLibrary, type StoredLibrary } from "./library.js";
import { statusCached, type CardStatus } from "./status.js";
import { upload } from "./upload.js";
import { createPairingCode, pairDevice, listDevices, revokeDevice } from "./pairing.js";
import { createConfirmToken, consumeConfirmToken } from "./confirm.js";
import {
  findRequestId,
  newNonce,
  storeRequestId,
  verifyRequest,
} from "./signing.js";
import { findDevice } from "./pairing.js";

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

  /**
   * The pairing exchange is the only unsigned endpoint (docs/SPEC.md section 7).
   * Every other /v1 route goes through `signed`, which checks the four headers.
   */
  app.addHook("preHandler", async (request, reply) => {
    if (!request.url.startsWith("/v1/")) return;
    if (request.url.split("?")[0] === "/v1/pair") return;
    const path = request.url.split("?")[0] ?? "";
    const reason = verifyRequest(
      deps.db,
      (id) => findDevice(deps.db, id),
      {
        deviceId: header(request.headers["x-dit-device"]),
        timestamp: header(request.headers["x-dit-timestamp"]),
        nonce: header(request.headers["x-dit-nonce"]),
        signature: header(request.headers["x-dit-signature"]),
      },
      request.method,
      path,
      // A request with no body signs the empty string, not "null".
      request.body === undefined || request.body === null
        ? ""
        : typeof request.body === "string"
          ? request.body
          : JSON.stringify(request.body),
      deps.now(),
    );
    if (reason) await reply.code(401).send({ error: reason });
  });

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

  app.post<{ Body: { pairingCode?: string; deviceName?: string } }>("/v1/pair", async (request) => {
    const { pairingCode, deviceName } = request.body ?? {};
    if (typeof pairingCode !== "string" || typeof deviceName !== "string") {
      return { paired: false };
    }
    const device = pairDevice(deps.db, pairingCode, deviceName, deps.now());
    if (!device) return { paired: false };
    return {
      paired: true,
      deviceId: device.id,
      secret: device.secret,
    };
  });

  app.post("/v1/pairing-codes", async () => {
    const created = createPairingCode(deps.db, deps.now());
    return { code: created.code, expiresAt: created.expiresAt };
  });

  app.get("/v1/devices", async () => listDevices(deps.db));

  app.delete<{ Params: { id: string } }>("/v1/devices/:id", async (request) => ({
    revoked: revokeDevice(deps.db, request.params.id, deps.now()),
  }));

  app.post<{ Body: { requestId?: string; confirmToken?: string } }>("/v1/confirm", async (request) => {
    const { requestId, confirmToken } = request.body ?? {};
    if (typeof requestId !== "string" || typeof confirmToken !== "string") {
      return { confirmed: false };
    }
    const confirmed = consumeConfirmToken(deps.db, confirmToken, deps.now());
    if (!confirmed) return { confirmed: false };
    const stored = findRequestId(deps.db, requestId);
    if (stored === undefined) return { confirmed: false };
    return { confirmed: true, answer: stored };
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

  app.get("/v1/nonce", async () => ({ nonce: newNonce() }));

  app.get("/v1/status", async () => {
    const stored = current();
    if (!stored) return { program: "foreign", defaultCurrent: false, checkedAt: deps.now() };
    return statusCached(deps.api, stored.library, deps.statusCache, deps.now());
  });

  app.post<{ Body: { requestId?: string; revision?: number; target?: UploadTarget } }>("/v1/upload", async (request, reply) => {
    const stored = current();
    if (!stored) return reply.code(409).send({ error: "no_library" });
    const revision = request.body?.revision;
    const target = request.body?.target;
    if (typeof revision !== "number" || target === undefined || target === null) {
      return reply.code(400).send({ error: "bad_request" });
    }

    // "Remove code" allows everything, so it is never a single tap: the first
    // request answers needs_confirm and carries a one-time token.
    if (target.kind === "open") {
      const confirm = createConfirmToken(deps.db, deps.now());
      const answer = {
        result: "needs_confirm",
        confirm: { token: confirm.token, expiresAt: confirm.expiresAt },
      };
      const requestId = request.body?.requestId;
      if (typeof requestId === "string") storeRequestId(deps.db, requestId, answer, deps.now());
      return answer;
    }

    // A repeated requestId returns the stored answer and uploads nothing
    // (RULES.md R16).
    const requestId = request.body?.requestId;
    if (typeof requestId === "string") {
      const stored = findRequestId(deps.db, requestId);
      if (stored !== undefined) return stored;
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
    const answer = await run;
    chain = Promise.resolve();
    if (typeof requestId === "string" && answer !== undefined) {
      storeRequestId(deps.db, requestId, answer, deps.now());
    }
    return answer;
  });
}

/** Compile without saving, for a preview. Used by later tasks. */
export function compilePreview(library: Library, target: UploadTarget, now: number): string {
  return compile(library, target, now).code;
}
/** Read one header value, which may be an array. */
function header(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}
