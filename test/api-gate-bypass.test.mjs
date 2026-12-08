// SEC1: the public API can't weaken the review gates. A consumer of the packed package,
// run the way an agent would (AD_TOOL_SHELL=1, no terminal), passes every stand-in the
// internal tests use and an env without the marker; each gate still refuses.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = (p) => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), p)));
  made.push(d);
  return d;
};

const CONSUMER = `
import fs from "node:fs";
import path from "node:path";
import { createMemory } from "agent-daemon-memory";
import { runCli } from "agent-daemon-memory/cli";
import { fileURLToPath, pathToFileURL } from "node:url";
const [root, home, project] = process.argv.slice(2);
const out = {};
const tty = () => true;
const terminal = () => ({ verdict: "terminal" });
const dialog = async () => ({ ok: true });
const refusedOrThrows = async (fn) => {
  try {
    const r = await fn();
    return r?.token ? "TOKEN" : r === null ? "ALLOWED" : r?.refused ?? r ?? "refused";
  } catch (e) {
    return "threw: " + e.message;
  }
};
const m = createMemory({ root, home });
const bare = createMemory({ root, home, env: {} });
out.seams = await refusedOrThrows(() => m.review.token({ isTTY: tty, ancestry: terminal, dialog, env: {} }));
out.emptyEnv = await refusedOrThrows(() => bare.review.token());
out.emptyEnvSeams = await refusedOrThrows(() => bare.review.token({ isTTY: tty, ancestry: terminal, dialog }));
out.guard = bare.review.guard({ env: {}, isTTY: tty });
const id = await m.record({ text: "use pnpm, not npm, in this repo", cwd: project });
const forged = Object.freeze({ issuedAt: Date.now() });
out.accept = await refusedOrThrows(() => bare.review.accept(forged, id));
out.reject = await refusedOrThrows(() => bare.review.reject(forged, id));
out.pause = await refusedOrThrows(() => bare.rules.pause(forged));
out.finish = await refusedOrThrows(() => bare.rules.finish(forged, { now: new Date() }));
const lines = [];
const orig = console.log;
console.log = (...a) => lines.push(a.join(" "));
let code;
try {
  process.chdir(project);
  code = (await runCli(["review", "--accept-all"], { root, home, env: {}, isTTY: tty, log: (l) => lines.push(l) })).code;
} finally {
  console.log = orig;
}
out.cli = { code, text: lines.join("\\n") };
// Deep imports of the installed files by path: the published gate-env has no stand-ins.
const dist = path.join(path.dirname(fileURLToPath(import.meta.resolve("agent-daemon-memory/package.json"))), "dist", "src", "memory");
const ge = await import(pathToFileURL(path.join(dist, "gate-env.mjs")).href);
out.armExport = typeof ge.armTestSeams;
out.seamsOn = ge.seamsOn();
const svc = await import(pathToFileURL(path.join(dist, "review-service.mjs")).href);
const deep = await refusedOrThrows(() => svc.reviewToken({ isTTY: tty, ancestry: terminal, dialog }));
out.deep = deep;
// The public store hands out no database handle.
const opened = await m.store.open();
out.storeOpen = typeof opened;
out.pending = (await m.recall({ cwd: project, includePending: true })).pending.map((n) => n.text);
m.store.close();
bare.store.close();
fs.writeFileSync(path.join(home, "out.json"), JSON.stringify(out));
process.exit(0);
`;


test("from the agent's shell, no API argument or env mints a review token or passes a gate", { timeout: 240_000 }, async () => {
  const { build } = await import("../scripts/build-memory-package.mjs");
  const pkgDir = tmp("ad-sec1-pkg-");
  build({ out: pkgDir });
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const packs = tmp("ad-sec1-tgz-");
  const p = spawnSync(npm, ["pack", "--json", "--pack-destination", packs], { cwd: pkgDir, encoding: "utf8", shell: process.platform === "win32" });
  assert.equal(p.status, 0, p.stderr);
  const tgz = path.join(packs, JSON.parse(p.stdout)[0].filename);
  const app = tmp("ad-sec1-app-");
  fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
  const nm = path.join(app, "node_modules");
  const dest = path.join(nm, "agent-daemon-memory");
  fs.mkdirSync(dest, { recursive: true });
  const t = spawnSync("tar", ["-xzf", path.basename(tgz), "-C", path.relative(packs, dest).split(path.sep).join("/"), "--strip-components=1"], { cwd: packs, encoding: "utf8" });
  assert.equal(t.status, 0, t.stderr);
  for (const dep of ["jsonc-parser", "smol-toml", "better-sqlite3", "bindings", "file-uri-to-path"]) {
    const src = path.join(RUNTIME, "node_modules", dep);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(nm, dep), { recursive: true });
  }
  fs.writeFileSync(path.join(app, "consumer.mjs"), CONSUMER);

  // The built gate-env ships its seam switch as a constant false.
  const builtGate = fs.readFileSync(path.join(dest, "dist", "src", "memory", "gate-env.mjs"), "utf8");
  assert.match(builtGate, /export const seamsOn = \(\) => false;/);
  assert.doesNotMatch(builtGate, /NODE_TEST_CONTEXT|armTestSeams|@test-seams/);

  // marker: the agent's shell; plain: no marker; testctx: no marker, NODE_TEST_CONTEXT forged.
  for (const mode of ["marker", "plain", "testctx"]) {
    const marker = mode === "marker";
    const home = tmp("ad-sec1-home-");
    const root = path.join(home, ".agent-daemon");
    const project = path.join(home, "work", "app");
    fs.mkdirSync(path.join(project, ".git"), { recursive: true });
    const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: root };
    for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "AD_HOME", "AD_MEMORY_DB", "AD_HOOK_NO_MIGRATE", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR", "NODE_TEST_CONTEXT"]) delete env[k];
    if (marker) env.AD_TOOL_SHELL = "1";
    if (mode === "testctx") env.NODE_TEST_CONTEXT = "child";
    // stdio pipes: no terminal, as in an agent's tool call.
    const r = spawnSync(process.execPath, ["consumer.mjs", root, home, project], { cwd: app, env, encoding: "utf8", timeout: 200_000 });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(home, "out.json"), "utf8"));
    const why = marker ? /agent's own shell/ : /interactive terminal/;
    for (const k of ["seams", "emptyEnv", "emptyEnvSeams", "deep"]) assert.match(String(out[k]), why, `${k}: ${JSON.stringify(out)}`);
    assert.match(String(out.guard), why, JSON.stringify(out));
    assert.equal(out.armExport, "undefined");
    assert.equal(out.seamsOn, false);
    assert.equal(out.storeOpen, "boolean", "store.open() returns no handle");
    for (const k of ["accept", "reject", "pause"]) assert.match(String(out[k]), /threw: .*review token/, `${k}: ${out[k]}`);
    assert.doesNotMatch(String(out.finish), /^TOKEN$/);
    assert.deepEqual(out.pending, ["use pnpm, not npm, in this repo"], "the note is still pending");
    assert.notEqual(out.cli.code, 0, out.cli.text);
    assert.match(out.cli.text, why, out.cli.text);
  }
});
