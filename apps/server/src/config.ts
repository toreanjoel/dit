import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The configuration the server runs with, read once from the environment at
 * start-up.
 *
 * Every value comes from an environment variable listed in `.env.example`
 * (docs/SPEC.md section 12). Secrets never live anywhere else (RULES.md R14).
 *
 * @param env - the environment to read. Defaults to `process.env`.
 * @returns the parsed configuration.
 * @throws when the mode is `live` and the server would break a rule: bound to
 *   all interfaces, a missing Investec credential, or an unset admin password
 *   hash.
 */
export interface Config {
  /** `mock` uses the fake card, `live` uses the real Investec API. */
  mode: "mock" | "live";
  /** Address the server listens on. Never all interfaces in live mode. */
  bindHost: string;
  /** Port the server listens on. */
  port: number;
  /** Directory holding the SQLite file. */
  dataDir: string;
  /** scrypt hash of the documents page password, `salt:hash` in hex. */
  adminPasswordHash: string | undefined;
  /** Investec credentials. Only read in live mode. */
  investec: {
    clientId: string | undefined;
    clientSecret: string | undefined;
    apiKey: string | undefined;
    cardKey: string | undefined;
    baseUrl: string;
  };
}

/** The address that means "reachable from the internet". */
const ALL_INTERFACES = new Set(["0.0.0.0", "::", "*"]);

/** Credential variables that must all be present in live mode. */
const LIVE_CREDENTIALS = [
  "INVESTEC_CLIENT_ID",
  "INVESTEC_CLIENT_SECRET",
  "INVESTEC_API_KEY",
] as const;

/**
 * Read `.env` into `process.env` when it exists, so `tsx scripts/...` and the
 * server both see the same values. Existing variables win.
 */
export function loadDotEnv(path = resolve(process.cwd(), ".env")): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match) continue;
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

/**
 * Build the configuration from the environment, checking the rules the server
 * must not break by starting up.
 *
 * @param env - the environment to read. Defaults to `process.env`.
 * @returns the parsed configuration.
 * @throws when live mode is bound to all interfaces, a credential is missing,
 *   or no admin password hash is set.
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = env.DIT_INVESTEC_MODE === "live" ? "live" : "mock";
  const bindHost = env.DIT_BIND_HOST ?? "127.0.0.1";
  const port = Number(env.DIT_PORT ?? 8787);
  const dataDir = env.DIT_DATA_DIR ?? resolve(process.cwd(), "data");
  const adminPasswordHash = env.DIT_ADMIN_PASSWORD_HASH;

  const problems: string[] = [];
  if (mode === "live") {
    if (ALL_INTERFACES.has(bindHost)) {
      problems.push("live mode must not bind to all interfaces (set DIT_BIND_HOST)");
    }
    for (const name of LIVE_CREDENTIALS) {
      if (!env[name]) problems.push(`${name} is missing`);
    }
    if (!adminPasswordHash) {
      problems.push("DIT_ADMIN_PASSWORD_HASH is missing (run pnpm set-password)");
    }
  }
  // Port 0 means "any free port", which the tests use.
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    problems.push(`DIT_PORT is not a valid port: ${env.DIT_PORT}`);
  }
  if (problems.length > 0) {
    throw new Error(`refusing to start: ${problems.join("; ")}`);
  }

  return {
    mode,
    bindHost,
    port,
    dataDir,
    adminPasswordHash,
    investec: {
      clientId: env.INVESTEC_CLIENT_ID,
      clientSecret: env.INVESTEC_CLIENT_SECRET,
      apiKey: env.INVESTEC_API_KEY,
      cardKey: env.INVESTEC_CARD_KEY,
      baseUrl: env.INVESTEC_BASE_URL ?? "https://openapi.investec.com",
    },
  };
}