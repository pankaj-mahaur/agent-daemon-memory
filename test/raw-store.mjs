// Test-only: a raw connection to a createMemory() store. store.open() hands out no handle
// (SQL on it would skip the review gate), so a test that seeds or inspects rows opens the
// file itself. Each connection closes when the test process's tests are done. Not shipped.
import path from "node:path";
import { after } from "node:test";
import { open } from "../src/memory/sqlite.mjs";

const opened = [];
after(() => {
  for (const h of opened.splice(0)) {
    try {
      h.close();
    } catch {
      // already closed
    }
  }
});

/** The store of `mem` over a connection of the test's own (created and migrated by the API first). */
export async function rawStore(mem) {
  await mem.store.open();
  const h = await open({ dbPath: path.join(mem.context.root, "episodic.db") });
  opened.push(h);
  return h;
}
