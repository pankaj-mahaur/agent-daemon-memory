// Catalog data on disk for the serving tests: built from invented items, or from a copy of the repo's
// own catalog with a few rows marked reviewed (nothing in the repo is).
import fs from "node:fs";
import path from "node:path";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { PRODUCT } from "../src/product.mjs";
import { CATALOG_DIR, makeItem, tempDir, writeCatalog } from "./catalog-tree.mjs";

export function writeData(dir, files) {
  for (const [name, bytes] of files) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), bytes);
  }
  return dir;
}

/** A plugin folder as a host names it in its plugin variable; its data goes in catalog/. */
export const pluginRoot = (t) => writeData(tempDir(t), new Map([[".claude-plugin/plugin.json", JSON.stringify({ name: PRODUCT.plugin })]]));

/** An item whose searchable words are its own. */
export function wordItem(id, { about = id.replace(/-/g, " "), body, refs = {}, ...over } = {}) {
  const item = makeItem(id, {
    title: id.replace(/-/g, " "),
    summary: `Notes. Use when ${about}.`,
    description: `Use when ${about}.`,
    use_when: [about],
    keywords: ["zzz"],
    not_for: [{ text: "other matters", use: null }],
    ...over,
  }, { body: body ?? `# ${id}\n\nPlain text.` });
  return { ...item, refs };
}

/** Unrelated items, so a searched word is rarer than the whole catalog, as in a real one. */
export const fillers = (n = 24) => Array.from({ length: n }, (_, i) => wordItem(`other-${String(i).padStart(2, "0")}`, {
  about: "a quiet field",
  category: "test",
  sub: ["tdd-and-suites", "stack-test-kits", "verification"][i % 3],
}));

/** -> the folder of the built data. */
export function builtData(t, items, { version, out, ...tree } = {}) {
  const src = writeCatalog(tempDir(t), { items, ...tree });
  return writeData(out ?? tempDir(t), buildCatalog(src, { version }).files);
}

/**
 * The repo's catalog with these items and bundles marked accepted and every other one proposed, built
 * without a release's lock files: the same answers whatever has been reviewed or released. -> the data folder.
 */
export function acceptedCopy(t, { ids, bundles = [], version, out }) {
  const src = tempDir(t);
  fs.cpSync(CATALOG_DIR, src, { recursive: true });
  for (const name of ["released.lock.json", "shipped-ids.lock"]) fs.rmSync(path.join(src, name), { force: true });
  const edit = (file, change) => fs.writeFileSync(file, `${JSON.stringify(change(JSON.parse(fs.readFileSync(file, "utf8"))), null, 2)}\n`);
  for (const category of fs.readdirSync(path.join(src, "items"))) {
    for (const id of fs.readdirSync(path.join(src, "items", category))) {
      // `since` carries no pre-release suffix
      edit(path.join(src, "items", category, id, "meta.json"), (m) => (ids.includes(id) ? { ...m, status: "accepted", since: version.replace(/-.*$/, "") } : { ...m, status: "proposed" }));
    }
  }
  for (const name of fs.readdirSync(path.join(src, "bundles"))) {
    edit(path.join(src, "bundles", name), (b) => ({ ...b, status: bundles.includes(b.id) ? "accepted" : "proposed" }));
  }
  return writeData(out ?? tempDir(t), buildCatalog(src, { version }).files);
}
