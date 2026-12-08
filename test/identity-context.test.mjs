// A3: identity comes from the injected context (src/env/context.mjs), never from where the
// package's files sit. A copy inside a project's node_modules runs hook, MCP and doctor exactly
// as one from npx or a global install; only an injected appId "ad" changes command names.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ownVersion } from "../src/memory/own-version.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { build } = await import("../scripts/build-memory-package.mjs");
const C = await import("../src/env/context.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = (p) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
  made.push(d);
  return d;
};

function run(cmd, args, { env, input, cwd }) {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { env, cwd, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (code) => resolve({ code, out, err }));
    c.stdin.end(input ?? "");
  });
}

/** One copy of the built package at dir (with the parsers npm installs next to it). */
function place(src, pkgDir, nodeModules) {
  fs.cpSync(src, pkgDir, { recursive: true });
  for (const dep of ["jsonc-parser", "smol-toml"]) fs.cpSync(path.join(RUNTIME, "node_modules", dep), path.join(nodeModules, dep), { recursive: true });
}

async function exercise(pkgDir, { env, cwd }) {
  const cli = path.join(pkgDir, "dist", "cli.mjs");
  const hook = path.join(pkgDir, "dist", "bin", "hook.mjs");
  const help = await run(process.execPath, [cli, "help"], { env, cwd });
  const doc = await run(process.execPath, [cli, "doctor", "--json"], { env, cwd });
  const ss = await run(process.execPath, [hook, "session-start"], { env, cwd, input: JSON.stringify({ session_id: "s1", cwd, hook_event_name: "SessionStart" }) });
  const tb = await run(process.execPath, [hook, "tool-before"], { env, cwd, input: JSON.stringify({ session_id: "s1", cwd, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } }) });
  const mcp = await run(process.execPath, [cli, "serve"], {
    env,
    cwd,
    input: [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ].map((m) => JSON.stringify(m)).join("\n") + "\n",
  });
  const tools = mcp.out.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2)?.result?.tools?.map((t) => t.name).sort();
  const checks = JSON.parse(doc.out.trim().split("\n").at(-1)).map((c) => `${c.code}:${c.host ?? ""}:${c.ok}`).sort();
  return { help, doc, ss, tb, tools, checks, all: [help, doc, ss, tb, mcp].map((r) => r.out + r.err).join("\n") };
}

test("a copy in <proj>/node_modules behaves as the npx copy: no 'ad' guesses, no refusals", { timeout: 120_000 }, async () => {
  const built = tmp("a3-build-");
  build({ out: built });
  const home = tmp("a3-home-");
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  const proj = path.join(tmp("a3-proj-"), "app");
  fs.mkdirSync(path.join(proj, ".git"), { recursive: true });
  fs.writeFileSync(path.join(proj, "package.json"), JSON.stringify({ name: "app", dependencies: { "agent-daemon-memory": "*" } }));
  const local = path.join(proj, "node_modules", "agent-daemon-memory");
  place(built, local, path.join(proj, "node_modules"));
  const npxRoot = path.join(tmp("a3-npx-"), "node_modules");
  const npx = path.join(npxRoot, "agent-daemon-memory");
  place(built, npx, npxRoot);

  const a = await exercise(local, { env, cwd: proj });
  const b = await exercise(npx, { env, cwd: proj });
  for (const [name, r] of [["local", a], ["npx", b]]) {
    assert.equal(r.help.code, 0, `${name} help: ${r.help.err}`);
    assert.equal(r.ss.code, 0, `${name} session-start: ${r.ss.err}`);
    assert.equal(r.tb.code, 0, `${name} tool-before: ${r.tb.err}`);
    assert.ok(r.tools?.includes("memory_record_correction"), `${name} MCP: ${r.all}`);
    assert.doesNotMatch(r.all, /\bad memory \w|is the install of the project/, `${name} guessed ad or refused`);
  }
  assert.equal(a.help.out, b.help.out);
  assert.deepEqual(a.tools, b.tools);
  assert.deepEqual(a.checks, b.checks);
  assert.equal(a.tb.out, b.tb.out);

  // The CLI route from inside the project refuses the project's own copy as the guard source.
  fs.mkdirSync(path.join(home, ".cursor"), { recursive: true });
  const set = await run(process.execPath, [path.join(local, "dist", "cli.mjs"), "install", "--host", "cursor", "--yes"], { env, cwd: proj });
  assert.match(set.out + set.err, /is the install of the project/, set.out + set.err);
  assert.ok(!fs.existsSync(path.join(env.AD_ROOT, "memory", "launch", "guard.json")), "nothing installed from the project copy");
});

test("refusal is the default for every context built in-process (review → rule-switch → setup builds one)", async () => {
  const inst = await import("../src/memory-install/install.mjs");
  const home = tmp("a3-ref-home-");
  const proj = path.join(tmp("a3-ref-proj-"), "app");
  const local = path.join(proj, "node_modules", "agent-daemon-memory");
  fs.mkdirSync(local, { recursive: true });
  fs.writeFileSync(path.join(local, "package.json"), JSON.stringify({ name: "agent-daemon-memory", version: "9.9.9" }));
  const env = { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  // rule-switch's codexCheckOnce: makeContext({ root, out, platform, lockWaitMs }), no cli flag.
  const ctx = inst.makeContext({ env, home, root: env.AD_ROOT, packageRoot: local, out: () => {}, platform: "win32", lockWaitMs: 50 });
  ctx.cwd = proj;
  assert.equal(ctx.allowProjectInstall, false);
  assert.throws(() => inst.installLauncher(ctx), /is the install of the project/);
  // Only an injected host opts out, explicitly.
  await C.withContext(C.createContext({ appId: "ad", allowProjectInstall: true }), async () => {
    assert.equal(inst.makeContext({ env, home }).allowProjectInstall, true);
  });
});

test("excludeRoots add to the package's own folder (a sibling in node_modules stays excluded too)", async () => {
  const scope = await import("../src/memory/scope.mjs");
  const home = tmp("a3-ex-home-");
  const nm = path.join(tmp("a3-ex-proj-"), "node_modules");
  const sibling = path.join(nm, "some-host");
  fs.mkdirSync(sibling, { recursive: true });
  const ctx = C.createContext({ excludeRoots: [sibling] });
  assert.deepEqual(ctx.excludeRoots, [C.PACKAGE_ROOT, sibling]);
  await C.withContext(ctx, async () => {
    assert.ok(scope.neverValid(sibling, { env: {}, home }));
    assert.ok(scope.neverValid(C.PACKAGE_ROOT, { env: {}, home }));
  });
  assert.equal(scope.neverValid(sibling, { env: {}, home }), null);
});

test("a registered clone checkout (dists.json route clone) is protected by path, whatever its entry file is called", async () => {
  const home = tmp("a3-clone-home-");
  const root = path.join(home, ".agent-daemon");
  const runtime = path.join(home, "work", "ad", "runtime");
  fs.mkdirSync(path.join(root, "memory", "launch"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "launch", "dists.json"), JSON.stringify({ dists: [{ path: runtime, version: "1.0.0", route: "clone" }] }));
  const sp = await import("../src/hooks/self-protect.mjs");
  assert.deepEqual(sp.cloneTrees({ root }), [runtime]);
  const entry = path.join(runtime, "src", "full-entry.mjs");
  const slash = (p) => p.replace(/\\/g, "/");
  const call = (command) => sp.selfProtect({ tool_name: "Bash", tool_input: { command }, cwd: home }, { env: { HOME: home, USERPROFILE: home, AD_ROOT: root }, home, root, platform: process.platform });
  assert.equal(call(`node ${slash(entry)} memory consolidate --apply-merges`)?.decision, "deny");
  assert.equal(call(`node ${slash(path.join(home, "elsewhere", "full-entry.mjs"))} memory consolidate --apply-merges`), null);
});

test("the default context is the standalone product; appId 'ad' only when injected", async () => {
  const def = C.getContext();
  assert.equal(def.appId, "standalone");
  assert.equal(def.viaLauncher, true);
  assert.deepEqual(def.excludeRoots, [C.PACKAGE_ROOT]);
  assert.ok(def.protect.paths.includes(C.PACKAGE_ROOT));
  assert.ok(!def.protect.words.cliFiles.includes("cli-full.mjs"));
  assert.throws(() => C.createContext({ appId: "other" }), /unknown appId/);

  const inst = await import("../src/memory-install/install.mjs");
  const home = tmp("a3-ctx-home-");
  const env = { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  assert.match(inst.makeContext({ env, home }).command("setup"), /^npx -y agent-daemon-memory@\S+ setup$/);
  assert.equal(inst.verbBase(inst.makeContext({ env, home })), `npx -y agent-daemon-memory@${ownVersion()}`);

  const adTree = path.join(home, "ad-runtime");
  const ad = C.createContext({ appId: "ad", env, home, root: path.join(home, "ad-root"), protect: { paths: [adTree], words: { cliFiles: ["cli-full.mjs"] } }, excludeRoots: [adTree] });
  await C.withContext(ad, async () => {
    const ctx = inst.makeContext({ env, home });
    assert.equal(ctx.viaLauncher, false);
    assert.equal(ctx.command("setup"), "ad memory setup");
    assert.equal(inst.verbBase(ctx), "ad");
    const sp = await import("../src/hooks/self-protect.mjs");
    assert.ok(sp.adFolders({ root: ad.root, home }).includes(adTree));
    const TB = await import("../src/hooks/tool-before.mjs");
    assert.equal(TB.selfProtectTriggered({ tool_input: { command: "node lib/cli-full.mjs" } }), true);
    const scope = await import("../src/memory/scope.mjs");
    assert.ok(scope.neverValid(adTree, { env, home }));
  });
  assert.equal(C.getContext().appId, "standalone", "withContext restores the default");
  const TB = await import("../src/hooks/tool-before.mjs");
  assert.equal(TB.selfProtectTriggered({ tool_input: { command: "node lib/cli-full.mjs" } }), false);
});

test("npm-only wording names the pinned package command; ad's wording only for appId ad", async () => {
  const { TEXTS } = await import("../src/memory/capture.mjs");
  const { renderReport } = await import("../src/memory/report.mjs");
  const pinnedReview = `npx -y agent-daemon-memory@${ownVersion()} review`;
  const rep = { days: 30, corrections: { total: 0, hooks: 0, tools: 0 }, repeats: { total: 0, rate: 0, shownFirst: 0, notShown: 0, unknown: 0 }, shown: { sessions: 0 }, feedback: { useful: 0, stale: 0, wrong: 0, precision: null }, waiting: 2, removedByPrompt: 1 };
  assert.ok(TEXTS.saved("x").includes(`(${pinnedReview})`));
  assert.ok(TEXTS.savedGlobal.includes(pinnedReview) && TEXTS.rateLimited.includes(pinnedReview));
  assert.match(renderReport(rep), new RegExp(`Waiting for review +2 +\\(${pinnedReview.replace(/[.@]/g, "\\$&")}\\)`));
  assert.doesNotMatch(renderReport(rep), /ad review/);
  await C.withContext(C.createContext({ appId: "ad" }), async () => {
    assert.match(TEXTS.saved("x"), /\(ad review\)/);
    assert.match(renderReport(rep), /\(ad review\)/);
  });
});
