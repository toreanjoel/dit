import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { compile, evaluate, type SamplePurchase, type UploadTarget } from "@dit/compiler";
import type { CardApi } from "@dit/investec";
import { readStatus, type CardStatus } from "./status.js";
import { mccsFor, type Library } from "@dit/schema";

/** What an upload answers with (docs/SPEC.md section 7, the result table). */
export type UploadResult =
  | { result: "uploaded"; status: unknown }
  | { result: "no_default" }
  | { result: "unknown_document"; id: string }
  | { result: "failed"; error: { code: string; detail: string }; status: unknown };

/** One step of the pipeline, so a failure says where it stopped. */
type FailureCode =
  | "sample_mismatch"
  | "readback_mismatch"
  | "compile"
  | "investec_error";

/** The fixed sample purchases every upload is checked against (docs/SPEC.md section 7, step 3). */
export const SAMPLE_PURCHASES: readonly SamplePurchase[] = [
  { cents: 12000, mcc: 5411 },
  { cents: 79900, mcc: 5411 },
  { cents: 80000, mcc: 5411 },
  { cents: 45000, mcc: 5812 },
  { cents: 30000, mcc: 5541 },
];

/** Everything the pipeline needs. Passed in, so tests can supply a fake card. */
export interface PipelineDeps {
  /** The database, for the audit row. */
  db: Database.Database;
  /** The Investec client, live or mock. */
  api: CardApi;
  /** Who asked for the upload, for the audit row. */
  actor: string;
  /** The clock, in epoch milliseconds. */
  now: () => number;
}

/**
 * Upload one program to the card, following docs/SPEC.md section 7 in order.
 *
 * Uploads run one at a time: the caller must hold the upload lock, because a
 * second upload while the first is in flight would race on the card. Nothing is
 * retried and nothing is queued (RULES.md R6).
 *
 * @param library - the saved library to compile from.
 * @param libraryRevision - the revision the caller looked at.
 * @param target - what to upload: the default, one custom document, or open.
 * @param deps - the database, the Investec client, the actor and the clock.
 * @returns the result and the card's status after the upload.
 */
export async function upload(
  library: Library,
  libraryRevision: number,
  target: UploadTarget,
  deps: PipelineDeps,
): Promise<UploadResult> {
  if (library.default === null) {
    audit(deps, "no_default");
    return { result: "no_default" };
  }
  if (target.kind === "custom" && !library.customs.some((doc) => doc.id === target.id)) {
    audit(deps, "unknown_document");
    return { result: "unknown_document", id: target.id };
  }
  if (libraryRevision !== library.revision) {
    audit(deps, "stale_revision");
    throw new StaleRevision(libraryRevision, library.revision);
  }

  // A timed document's end time is the server's clock plus its minutes.
  const document =
    target.kind === "custom" ? library.customs.find((doc) => doc.id === target.id) : undefined;
  const expiresAt =
    document?.minutes === undefined ? undefined : deps.now() + document.minutes * 60_000;
  const uploadTarget: UploadTarget =
    target.kind === "custom" ? { kind: "custom", id: target.id, expiresAt } : target;

  let compiled: ReturnType<typeof compile>;
  try {
    compiled = compile(library, uploadTarget, deps.now());
  } catch (error) {
    return failed(deps, "compile", error);
  }

  // Step 3: the sample purchases must agree with a direct reading of the documents.
  const mismatch = SAMPLE_PURCHASES.find(
    (purchase) =>
      evaluate(compiled.code, purchase, deps.now()) !== documentsAllow(library, uploadTarget, purchase, deps.now()),
  );
  if (mismatch) {
    audit(deps, "sample_mismatch");
    return {
      result: "failed",
      error: { code: "sample_mismatch", detail: `the compiled code disagrees at ${mismatch.cents}c` },
      status: await statusAfter(deps, library),
    };
  }

  try {
    const codeId = await deps.api.saveCode(compiled.code);
    await deps.api.publishCode(codeId);
    const published = (await deps.api.getPublishedCode()).join("");
    const readBack = createHash("sha256").update(published).digest("hex");
    if (readBack !== compiled.hash) {
      audit(deps, "readback_mismatch");
      return {
        result: "failed",
        error: { code: "readback_mismatch", detail: "the published code does not match what was sent" },
        status: await statusAfter(deps, library),
      };
    }
  } catch (error) {
    return failed(deps, "investec_error", error);
  }

  audit(deps, "uploaded");
  return { result: "uploaded", status: await statusAfter(deps, library) };
}

/**
 * Whether the documents themselves allow a purchase, read straight from the
 * library rather than from the compiled code. Used only to check the compiler.
 *
 * @param library - the saved library.
 * @param target - what was compiled.
 * @param purchase - the purchase to check.
 * @returns whether at least one clause allows it.
 */
export function documentsAllow(
  library: Library,
  target: UploadTarget,
  purchase: SamplePurchase,
  now: number,
): boolean {
  if (target.kind === "open") return true;
  if (library.default === null) return false;
  if (!Number.isFinite(purchase.cents) || purchase.cents <= 0) return false;

  const fits = (clause: Library["customs"][number]["clauses"][number]): boolean => {
    let limit: number | null = null;
    let mcc: readonly number[] | null = null;
    for (const condition of clause.conditions) {
      if (condition.type === "amount") {
        limit = condition.op === "under" ? condition.cents : condition.cents + 1;
      } else {
        mcc = mccsFor(condition.shop);
      }
    }
    return (
      (limit === null || purchase.cents < limit) && (mcc === null || mcc.includes(purchase.mcc))
    );
  };

  if (library.default.clauses.some(fits)) return true;
  if (target.kind !== "custom") return false;
  const document = library.customs.find((doc) => doc.id === target.id);
  if (document === undefined) return false;
  if (document.minutes !== undefined && target.expiresAt !== undefined && now >= target.expiresAt) {
    return false;
  }
  return document.clauses.some(fits);
}

/** Read the card once more, after a success or a failure, for the answer. */
async function statusAfter(deps: PipelineDeps, library: Library): Promise<CardStatus> {
  try {
    return await readStatus(deps.api, library, deps.now());
  } catch {
    return { program: "foreign", defaultCurrent: false, checkedAt: deps.now() };
  }
}

/** Turn a thrown error into a `failed` answer and an audit row. */
function failed(deps: PipelineDeps, code: FailureCode, error: unknown): UploadResult {
  audit(deps, code);
  return {
    result: "failed",
    error: { code, detail: error instanceof Error ? error.message : String(error) },
    status: { program: "foreign", defaultCurrent: false, checkedAt: deps.now() },
  };
}

/** Write one audit row. Secrets never go in: only a hash of the code. */
function audit(deps: PipelineDeps, result: string, codeHash?: string): void {
  deps.db
    .prepare("INSERT INTO audit (at, actor, target, result, code_hash) VALUES (?, ?, ?, ?, ?)")
    .run(new Date(deps.now()).toISOString(), deps.actor, "upload", result, codeHash ?? null);
}

/** Raised when the caller's revision is behind the saved library. */
export class StaleRevision extends Error {
  constructor(
    readonly seen: number,
    readonly current: number,
  ) {
    super(`the library changed: the device saw revision ${seen}, the server has ${current}`);
    this.name = "StaleRevision";
  }
}