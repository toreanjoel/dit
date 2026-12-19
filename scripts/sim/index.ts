import { createPairingCode } from "../../apps/server/src/pairing.js";
import { openDatabase } from "../../apps/server/src/db.js";
import { call, pair, saveIdentity, SERVER_URL } from "./client.js";
import { compile } from "../../packages/compiler/src/index.js";
import { readLibrary } from "../../apps/server/src/library.js";
import { readConfig } from "../../apps/server/src/config.js";

/**
 * The simulator: it stands in for the phone and the watch, so one command
 * proves the whole path works (docs/SPEC.md section 15, task 10).
 *
 * It talks HTTP to a running server. Nothing here is a shortcut around the
 * signing rules — every request is signed exactly as a device signs it.
 *
 * Commands: `pair <code>`, `code <morse>`, `upload <default|document-id>`,
 * `status` and `show <default|document-id>`, which prints the compiled program for the Investec IDE.
 */
async function main(): Promise<void> {
  const [command, argument] = process.argv.slice(2);

  switch (command) {
    case "pairing-code": {
      // The documents page makes this code; the simulator makes one to pair with.
      const db = openDatabase(process.env.DIT_DATA_DIR ?? "./data");
      const created = createPairingCode(db, Date.now());
      console.log(`Pairing code: ${created.code} (expires ${new Date(created.expiresAt).toISOString()})`);
      console.log(`Pair with: pnpm sim pair ${created.code}`);
      db.close();
      return;
    }
    case "pair": {
      if (!argument) throw new Error("usage: pnpm sim pair <code>");
      const answer = await pair(argument, "simulator");
      if (answer.paired !== true) throw new Error("that code was not accepted");
      saveIdentity(answer);
      console.log(`Paired as ${String(answer.deviceId).slice(0, 8)}…`);
      return;
    }
    case "code": {
      if (!argument) throw new Error("usage: pnpm sim code <morse>");
      const answer = await call("POST", "/v1/resolve", { code: argument });
      const match = answer.match as { name?: string; minutes?: number | null } | null;
      console.log(match ? `${argument} = ${match.name}` : `${argument} matches nothing`);
      return;
    }
    case "upload": {
      if (!argument) throw new Error("usage: pnpm sim upload <default|document-id>");
      const documents = await call("GET", "/v1/documents");
      const revision = documents.revision as number;
      const target =
        argument === "default" ? { kind: "default" } : { kind: "custom", id: argument };
      const answer = await call("POST", "/v1/upload", {
        requestId: `sim-${Date.now()}`,
        revision,
        target,
      });
      console.log(JSON.stringify(answer, null, 2));
      return;
    }
    case "show": {
      // Print the compiled program, so it can be pasted into the Investec IDE.
      const config = readConfig();
      const db = openDatabase(config.dataDir);
      const stored = readLibrary(db);
      db.close();
      if (!stored) throw new Error("no library saved. Run: pnpm seed-default");
      const target =
        !argument || argument === "default"
          ? ({ kind: "default" } as const)
          : ({ kind: "custom", id: argument } as const);
      const compiled = compile(stored.library, target, Date.now());
      console.log(compiled.code);
      return;
    }
    case "status": {
      console.log(JSON.stringify(await call("GET", "/v1/status"), null, 2));
      return;
    }
    default:
      throw new Error(
        `unknown command "${command ?? ""}". Use: pairing-code, pair, code, upload, status. Server: ${SERVER_URL}`,
      );
  }
}

await main();