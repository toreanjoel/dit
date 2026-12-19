import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { newNonce, signRequest } from "./sign.js";

/** Where the paired device's identity is kept between simulator runs. */
const IDENTITY_FILE = join(tmpdir(), "dit-sim-device.json");

/** One saved identity. */
interface Identity {
  deviceId: string;
  secret: string;
}

/** The server to talk to. */
export const SERVER_URL = process.env.DIT_SIM_URL ?? "http://127.0.0.1:8787";

/**
 * Send one request, signing it the way a paired device does.
 *
 * @param method - the HTTP method.
 * @param path - the request path.
 * @param body - the JSON body, or none.
 * @returns the parsed answer.
 * @throws when no device is paired yet, or the server refuses the request.
 */
export async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const identity = readIdentity();
  const text = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = newNonce();
  const response = await fetch(`${SERVER_URL}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-dit-device": identity.deviceId,
      "x-dit-timestamp": timestamp,
      "x-dit-nonce": nonce,
      "x-dit-signature": signRequest(identity.secret, method, path, timestamp, nonce, text),
    },
    body: text.length > 0 ? text : undefined,
  });
  const answer = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`${method} ${path} refused: ${JSON.stringify(answer)}`);
  return answer;
}

/**
 * Send the pairing exchange, which is the one request a device sends without
 * an identity (docs/SPEC.md section 7).
 *
 * @param pairingCode - the one-time code from the documents page.
 * @param deviceName - the name to give the device.
 * @returns the server's answer, including the device id and secret.
 * @throws when the server refuses the request.
 */
export async function pair(
  pairingCode: string,
  deviceName: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${SERVER_URL}/v1/pair`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pairingCode, deviceName }),
  });
  const answer = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`pairing refused: ${JSON.stringify(answer)}`);
  return answer;
}

/** Read the saved device identity, or fail with a hint. */
function readIdentity(): Identity {
  if (!existsSync(IDENTITY_FILE)) {
    throw new Error("not paired yet. Run: pnpm sim pair <code>");
  }
  return JSON.parse(readFileSync(IDENTITY_FILE, "utf8")) as Identity;
}

/**
 * Save the device identity from a pairing exchange.
 *
 * @param answer - the answer from `POST /v1/pair`.
 */
export function saveIdentity(answer: Record<string, unknown>): void {
  writeFileSync(
    IDENTITY_FILE,
    JSON.stringify({ deviceId: answer.deviceId, secret: answer.secret }, null, 2),
  );
}