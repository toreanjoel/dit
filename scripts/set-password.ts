import { appendFile, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { resolve } from "node:path";
import { hashPassword } from "../apps/server/src/password.js";

/**
 * Create `DIT_ADMIN_PASSWORD_HASH` for the documents page.
 *
 * The password is typed twice and never echoed. The hash is written to `.env`
 * in the project root, replacing any earlier `DIT_ADMIN_PASSWORD_HASH` line.
 * The plain password is never written anywhere.
 *
 * @param envFile - where to write the hash. Defaults to `.env` in the
 *   project root.
 */
export async function setPassword(envFile = resolve(process.cwd(), ".env")): Promise<void> {
  const rl = createInterface({ input: stdin, output: stdout });
  const first = await rl.question("Documents page password: ");
  const second = await rl.question("Repeat it: ");
  rl.close();
  if (first.length === 0) throw new Error("the password must not be empty");
  if (first !== second) throw new Error("the two passwords do not match");

  const line = `DIT_ADMIN_PASSWORD_HASH=${hashPassword(first)}`;
  let contents = "";
  try {
    contents = await readFile(envFile, "utf8");
  } catch {
    contents = "";
  }
  const kept = contents
    .split("\n")
    .filter((entry) => !entry.startsWith("DIT_ADMIN_PASSWORD_HASH="))
    .join("\n");
  await writeFile(envFile, `${kept.replace(/\n*$/, "")}\n${line}\n`);
  if (!contents.includes("DIT_ADMIN_PASSWORD_HASH=")) {
    await appendFile(envFile, "");
  }
  console.log(`Wrote DIT_ADMIN_PASSWORD_HASH to ${envFile}. Restart the server.`);
}

const runDirectly = process.argv[1] && process.argv[1].endsWith("set-password.ts");
if (runDirectly) {
  await setPassword();
}