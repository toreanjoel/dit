// The one entry point: createCardApi(mode) returns the live or the mock client.
import {
  createLiveApi,
  createLiveClient,
  type InvestecClientLike,
  type LiveClientEnv,
} from "./live.js";
import { createMockApi } from "./mock.js";
import type { CardApi } from "./types.js";

export type { CardApi, DitCard, Purchase } from "./types.js";
export { maskCardNumber, toDitCard } from "./live.js";
export type { InvestecClientLike, LiveClient, LiveClientEnv, RawCard } from "./live.js";
export { createLiveApi, createLiveClient } from "./live.js";
export { createMockApi } from "./mock.js";
export { notImplemented } from "./types.js";

/** Which Investec client to build: the real API or the offline mock. */
export type Mode = "mock" | "live";

/** Extra inputs for createCardApi. Both are optional and test-only. */
export interface CreateOptions {
  /** A fake Investec client, for tests only. */
  client?: InvestecClientLike;
  /** Credentials source. Defaults to process.env. */
  env?: NodeJS.ProcessEnv;
}

const REQUIRED = [
  "INVESTEC_CLIENT_ID",
  "INVESTEC_CLIENT_SECRET",
  "INVESTEC_API_KEY",
] as const;

/** Throw a clear message naming every credential missing from .env. */
export function requiredEnv(env: NodeJS.ProcessEnv): LiveClientEnv {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `missing credentials in .env: ${missing.join(", ")}. ` +
        "Copy .env.example to .env and fill it in. See docs/SETUP.md.",
    );
  }
  return {
    INVESTEC_CLIENT_ID: env.INVESTEC_CLIENT_ID as string,
    INVESTEC_CLIENT_SECRET: env.INVESTEC_CLIENT_SECRET as string,
    INVESTEC_API_KEY: env.INVESTEC_API_KEY as string,
    INVESTEC_BASE_URL: env.INVESTEC_BASE_URL,
  };
}

/** The one way the rest of Dit builds an Investec client. */
export async function createCardApi(
  mode: Mode,
  options: CreateOptions = {},
): Promise<CardApi> {
  if (mode === "mock") {
    return createMockApi();
  }
  const client =
    options.client ?? (await createLiveClient(requiredEnv(options.env ?? process.env)));
  return createLiveApi(client);
}