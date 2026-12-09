// No pack code starts a process of its own: git goes through verify/git-safe.mjs (plugin-packs-2, 3.4). A pack file that imports
// child_process, or builds a command string, is a way around the filter, hook and textconv guards.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "packs");
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.mjs$/.test(e.name) ? [path.join(d, e.name)] : []));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("nothing under src/packs imports child_process or spawns a process", () => {
  const all = files(SRC);
  assert.ok(all.length >= 6, "the pack files were found");
  for (const f of all) {
    const code = strip(fs.readFileSync(f, "utf8"));
    assert.doesNotMatch(code, /child_process|\bexecFile(Sync)?\s*\(|\bspawn(Sync)?\s*\(|\bexecSync\s*\(|(?<![.\w])exec\s*\(|safe-spawn/, path.relative(SRC, f));
  }
});

test("git-facts reaches git only through git-safe, and the fingerprint through verify's own treeOf", () => {
  const code = strip(fs.readFileSync(path.join(SRC, "git-facts.mjs"), "utf8"));
  assert.match(code, /from "\.\.\/verify\/git-safe\.mjs"/);
  assert.match(code, /from "\.\.\/verify\/fingerprint\.mjs"/);
  assert.match(code, /safeGit\(/);
  assert.doesNotMatch(code, /"git"/);
});
