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
export type {
  InvestecCardLike,
  InvestecClientLike,
  LiveClient,
  LiveClientEnv,
  RawCard,
  RawCardCode,
  RawSimulateInput,
} from "./live.js";
export { createLiveApi, createLiveClient } from "./live.js";
export { createMockApi } from "./mock.js";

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

/**
 * Check that every credential the live client needs is present, and return
 * them as one object. The three values never reach a log or a print.
 *
 * @param env The environment to read, usually process.env after loading .env.
 * @returns The credentials, ready for createLiveClient.
 * @throws Error naming every missing variable, when any of the three is absent.
 */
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

/**
 * The one way the rest of Dit builds an Investec client (RULES.md R22).
 * Mock mode never looks at credentials or the network. Live mode reads the
 * credentials from the environment, or uses an injected fake in tests.
 *
 * @param mode "mock" for the offline client, "live" for the real API.
 * @param options Optional test hooks: a fake client and/or an env source.
 * @returns The chosen CardApi. In task 2 only listCards works on either.
 * @throws Error naming every missing credential, in live mode with no .env.
 */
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