#!/usr/bin/env node
// Builds the catalog from catalog/.
//   node scripts/build-catalog.mjs              rewrite the generated files kept in catalog/, the
//                                               router's grep files and docs/catalog-credits.md
//   node scripts/build-catalog.mjs --check      exit 1 if any of them is out of date
//   node scripts/build-catalog.mjs --out <dir>  write the shipped data into an empty folder
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { shippedNames } from "../src/catalog/build/reserved.mjs";
import { HOST_BUNDLED } from "../src/flows/catalog.mjs";
import { fromPacks } from "../src/packs/registry.mjs";
import { PRODUCT } from "../src/product.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = path.join(ROOT, "catalog");
const ROUTER = "skills/catalog/catalog-guide/references";

const folders = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const typed = (dir, name) => /^disable-model-invocation: true\r?$/m.test(fs.readFileSync(path.join(ROOT, dir, name, "SKILL.md"), "utf8"));

/** catalog/shipped-names.json, from the built plugin trees, the runtime packs and the reserved lists. */
function shippedNamesJson() {
  const memory = `plugins/${PRODUCT.plugin}/skills`;
  const pluginSkills = folders(memory);
  return `${JSON.stringify(shippedNames({
    pluginSkills,
    typedCommands: pluginSkills.filter((n) => typed(memory, n)),
    flowCommands: folders("plugins/flow/skills"),
    packSkills: fromPacks("skills").map((s) => s.item.name),
    hostBundled: HOST_BUNDLED,
  }), null, 2)}\n`;
}

function main(argv) {
  const [flag, value] = argv;
  if (flag === "--out" && value) {
    const out = path.resolve(value);
    if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} is not empty`);
    for (const [name, bytes] of buildCatalog(CATALOG).files) {
      fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
      fs.writeFileSync(path.join(out, name), bytes);
    }
    return 0;
  }
  if (flag !== undefined && flag !== "--check") throw new Error(`unknown argument ${flag}; use --check or --out <dir>`);
  const check = flag === "--check";
  const stale = [];
  const put = (name, bytes, dir = "catalog") => {
    const file = path.join(ROOT, dir, name);
    const have = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
    if (have === bytes.toString()) return;
    if (check) return stale.push(`${dir}/${name}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  };
  // First: the build reads it.
  put("shipped-names.json", shippedNamesJson());
  const built = buildCatalog(CATALOG);
  for (const [name, bytes] of built.committed) put(name, bytes);
  for (const [name, text] of built.fallback) put(name, text, ROUTER);
  put("catalog-credits.md", built.credits, "docs");
  // The folder holds generated files only: the file of an emptied category goes.
  const router = path.join(ROOT, ROUTER);
  for (const name of fs.existsSync(router) ? fs.readdirSync(router) : []) {
    if (built.fallback.has(name)) continue;
    if (check) stale.push(`${ROUTER}/${name}`);
    else fs.rmSync(path.join(router, name));
  }
  if (stale.length) console.error(`out of date: ${stale.join(", ")}. Run node scripts/build-catalog.mjs`);
  return stale.length ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
