import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.js";
import { checkPassword } from "./password.js";

/** An open admin session. */
export interface AdminSession {
  /** The token to send back as a cookie. */
  token: string;
  /** When the session expires, as epoch milliseconds. */
  expiresAt: number;
}

/** How long an admin session lasts. */
const SESSION_MS = 12 * 60 * 60 * 1000;

/**
 * Check the admin password and start a session.
 *
 * Sessions live in memory only. There are no timers and no scheduled jobs
 * (RULES.md R6): expiry is checked when a request arrives.
 *
 * @param config - the running configuration.
 * @param password - the password the owner typed.
 * @returns the new session, or `undefined` when the password is wrong or no
 *   password hash is set.
 */
export function login(config: Config, password: string): AdminSession | undefined {
  if (!checkPassword(password, config.adminPasswordHash)) return undefined;
  return {
    token: randomBytes(32).toString("base64url"),
    expiresAt: Date.now() + SESSION_MS,
  };
}

/**
 * Whether a session token is still valid.
 *
 * @param sessions - the live tokens held in memory.
 * @param token - the token from the request cookie.
 * @returns whether it is present and unexpired.
 */
export function isValidSession(
  sessions: Map<string, number>,
  token: string | undefined,
): boolean {
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (expiresAt === undefined) return false;
  if (expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

/**
 * End a session.
 *
 * @param sessions - the live tokens held in memory.
 * @param token - the token to drop.
 */
export function logout(sessions: Map<string, number>, token: string | undefined): void {
  if (token) sessions.delete(token);
}

/**
 * Read the session token from a cookie header.
 *
 * @param cookie - the value of the `cookie` request header, if any.
 * @returns the token, or `undefined`.
 */
export function tokenFromCookie(cookie: string | undefined): string | undefined {
  if (!cookie) return undefined;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === "dit_admin") {
      const value = rest.join("=") ?? "";
      return value.length > 0 ? value : undefined;
    }
  }
  return undefined;
}

/**
 * Compare two strings without leaking their contents through timing.
 *
 * Kept for the signing work in task 9, which compares request signatures.
 *
 * @param a - one value.
 * @param b - the other value.
 * @returns whether they are equal.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}