import { readConfig } from "../apps/server/src/config.js";
import { openDatabase } from "../apps/server/src/db.js";
import { readLibrary, saveLibrary } from "../apps/server/src/library.js";

/**
 * Save the default document, so the first live upload has something to put on
 * the card. The documents page (tasks 12 and 13) is where this will be typed
 * in; until then this writes it through the same validated path.
 *
 * The default is: purchases under R800 at groceries, nothing else. Run
 * `pnpm seed-default` once, then upload with `pnpm sim upload default`.
 */
const DEFAULT_LIBRARY = {
  version: 1,
  revision: 0,
  default: {
    id: "default",
    kind: "default",
    name: "Everyday",
    clauses: [
      {
        conditions: [
          { type: "amount", op: "under", cents: 80000 },
          { type: "shop", shop: "groceries" },
        ],
      },
    ],
  },
  customs: [],
};

const config = readConfig();
const db = openDatabase(config.dataDir);
const existing = readLibrary(db);
if (existing) {
  console.log(`A library is already saved (revision ${existing.revision}). Nothing changed.`);
} else {
  const saved = saveLibrary(db, DEFAULT_LIBRARY);
  console.log(`Saved the default document as revision ${saved.revision}.`);
}
db.close();