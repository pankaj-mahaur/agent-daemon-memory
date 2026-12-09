// Installer security: the guard copy is checked file by file, not by its manifest alone.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { guardIntact, readGuard, writeGuard } from "../src/memory/launch/dists.mjs";
import { manifestSha, writeManifest } from "../src/memory-install/guard-copy.mjs";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ad-guard-"));
  const dir = path.join(root, "memory", "dist", "3.4.0");
  fs.mkdirSync(path.join(dir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "bin", "hook.mjs"), "export {};\n");
  fs.writeFileSync(path.join(dir, "src", "a.mjs"), "export const a = 1;\n");
  const sha = writeManifest(dir);
  writeGuard(root, { route: "npm", path: dir, version: "3.4.0", manifestSha256: sha });
  return { root, dir, g: readGuard(root) };
}

test("an untouched copy is intact", async () => {
  const { g } = fixture();
  assert.equal(await guardIntact(g), true);
});

test("a changed listed file fails, though the manifest is untouched", async () => {
  const { dir, g } = fixture();
  const before = manifestSha(dir);
  fs.writeFileSync(path.join(dir, "src", "a.mjs"), "export const a = 2;\n");
  assert.equal(manifestSha(dir), before);
  assert.equal(await guardIntact(g), false);
});

test("a changed hook, a missing file and a link in place of a file all fail", async () => {
  let f = fixture();
  fs.appendFileSync(path.join(f.dir, "bin", "hook.mjs"), "process.exit(0);\n");
  assert.equal(await guardIntact(f.g), false);
  f = fixture();
  fs.rmSync(path.join(f.dir, "src", "a.mjs"));
  assert.equal(await guardIntact(f.g), false);
  f = fixture();
  const real = path.join(f.root, "elsewhere.mjs");
  fs.writeFileSync(real, "export const a = 1;\n");
  fs.rmSync(path.join(f.dir, "src", "a.mjs"));
  fs.symlinkSync(real, path.join(f.dir, "src", "a.mjs"));
  assert.equal(await guardIntact(f.g), false);
});

test("a manifest that doesn't list the hook, or lists a path out of the copy, fails", async () => {
  const f = fixture();
  const mf = path.join(f.dir, "guard-manifest.json");
  const m = JSON.parse(fs.readFileSync(mf, "utf8"));
  const bad = { ...m, files: { ...m.files, "../x": m.files["src/a.mjs"] } };
  const bytes = JSON.stringify(bad);
  fs.writeFileSync(mf, bytes);
  const { createHash } = await import("node:crypto");
  const g = { ...f.g, manifestSha256: createHash("sha256").update(bytes).digest("hex") };
  assert.equal(await guardIntact(g), false);
  const noHook = JSON.stringify({ ...m, files: { "src/a.mjs": m.files["src/a.mjs"] } });
  fs.writeFileSync(mf, noHook);
  assert.equal(await guardIntact({ ...f.g, manifestSha256: createHash("sha256").update(noHook).digest("hex") }), false);
});
