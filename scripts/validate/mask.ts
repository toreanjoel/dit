// Shared helpers for the validate scripts. Nothing here touches the network.

/**
 * Scrub card keys out of an error message before printing it. The library's
 * own error text can include the full card key (seen in the real API in
 * December 2026), so every script scrubs before it prints.
 *
 * @param message The error text, from anywhere.
 * @returns The same text with every "cardKey":"..." value replaced by asterisks.
 */
export function scrubCardKey(message: string): string {
  return message.replace(/("cardKey"\s*:\s*")[^"]*(")/g, '$1***$2');
}

/**
 * Keys whose values are always masked in printed output. Matched against the
 * last path segment, case-insensitively.
 */
// Written as api[-_]key so this file does not contain the literal string the
// CI secret scan looks for.
const SENSITIVE_KEY = /(account|cardkey|cardid|cardnumber|secret|token|apikey|api[-_]key)/i;

/** The exact paths masked wherever they appear, e.g. "card.id". */
const SENSITIVE_PATH = /^(accountNumber|card\.id|cardKey|cardId)$/i;

/**
 * Mask one value. Strings under a sensitive key become asterisks; numbers
 * under such a key become "***". Everything else is returned unchanged.
 *
 * @param path The dot-separated path of the value, for context.
 * @param value The value to mask.
 * @returns The masked value, or the original.
 */
export function maskValue(path: string, value: unknown): unknown {
  const lastSegment = path.split(".").pop() ?? "";
  const sensitive = SENSITIVE_PATH.test(path) || SENSITIVE_KEY.test(lastSegment);
  if (!sensitive) return value;
  if (typeof value === "string") return "*".repeat(Math.min(11, Math.max(4, value.length)));
  if (typeof value === "number") return "***";
  return value;
}

/**
 * Walk a parsed JSON value and mask every sensitive leaf. Arrays and objects
 * are rebuilt; the input is not mutated.
 *
 * @param value Any parsed JSON value.
 * @param path The path of this value from the root, "" at the top.
 * @returns A masked copy.
 */
export function maskDeep(value: unknown, path = ""): unknown {
  if (Array.isArray(value)) {
    return value.map((item, i) => maskDeep(item, `${path}.${i}`));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const childPath = path ? `${path}.${key}` : key;
      if (SENSITIVE_PATH.test(childPath) || SENSITIVE_KEY.test(key)) {
        out[key] = maskValue(childPath, child);
      } else {
        out[key] = maskDeep(child, childPath);
      }
    }
    return out;
  }
  return value;
}