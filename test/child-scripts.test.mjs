// Every child script src/ starts by path (new URL("./x.mjs", import.meta.url): spawn, fork,
// Worker) exists in this repo and is in the published package's closure.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const { childScripts, closure } = await import("../scripts/build-memory-package.mjs");

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".mjs") ? [path.join(d, e.name)] : []));

test("every child script src/ starts by path exists and is in the build closure", () => {
  const inBuild = new Set(closure().files);
  const found = [];
  for (const file of walk(path.join(ROOT, "src"))) {
    for (const child of childScripts(fs.readFileSync(file, "utf8"))) {
      const abs = path.resolve(path.dirname(file), child);
      const rel = path.relative(ROOT, abs).split(path.sep).join("/");
      found.push(rel);
      assert.ok(fs.existsSync(abs), `${path.relative(ROOT, file)} starts ${rel}, which is missing`);
      assert.ok(inBuild.has(rel), `${rel} is not in the package closure`);
    }
  }
  for (const known of ["src/memory/rule-preview-worker.mjs", "src/memory/migrate-job.mjs", "src/memory/recall-context-job.mjs"]) assert.ok(found.includes(known), `${known} found`);
});

test("childScripts reads new URL child paths, not comments or plain URLs", () => {
  assert.deepEqual(childScripts(`new Worker(new URL("./w.mjs", import.meta.url));\n// new URL("./gone.mjs", import.meta.url)\nnew URL("https://x.y/a.mjs");`), ["./w.mjs"]);
  assert.deepEqual(childScripts("fork(new URL(`../b.cjs`, import.meta.url)); spawn(new URL('./c.js', import.meta.url));"), ["../b.cjs", "./c.js"]);
});
