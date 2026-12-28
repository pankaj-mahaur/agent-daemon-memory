// F1b: buildFlows() and the <flows> plugin it writes (plugin-skills-workflows 05 §F1b; 03 §2.1,
// §4): the tree (skills, 9 agent files, 4 workflows, the guard hooks in exec form, server/ and its
// closure, scripts/, README, LICENSE, NOTICE), the built server's verbs, that building or installing
// it leaves memory's plugin (its MCP server, hooks and release artifacts) byte-identical, and the
// `flows status --allow` paste block (v15.2).

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, flowsDependencyRange, FLOWS_GUARD_MATCHER, FLOWS_PLUGIN, TARGETS } from "../scripts/build-host-packages.mjs";
import { pasteBlock, PREFIX as PASTE_PREFIX } from "../src/flows/paste-block.mjs";
import { PREFIX } from "../src/flows/render-claude.mjs";
import { screenBash } from "../src/flows/bash-screen.mjs";
import { snapshotLines } from "../src/flows/templates.mjs";

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-build-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const out = path.join(tmp, "out");
const { version: VERSION } = build({ out, targets: ["claude-code"] });
const PLUGIN = path.join(out, "claude-code", "plugins", FLOWS_PLUGIN);
const ls = (d) => fs.readdirSync(path.join(PLUGIN, d)).sort();

test("the plugin tree: skills, 10 agents, 6 workflows, hooks, server, scripts, README, LICENSE, NOTICE", () => {
  assert.equal(FLOWS_PLUGIN, PREFIX);
  assert.equal(PASTE_PREFIX, PREFIX);
  assert.deepEqual(ls("agents").length, 10);
  assert.deepEqual(ls("workflows"), ["build-run.js", "critique-run.js", "fix-run.js", "iterate-run.js", "parallel-run.js", "project-run.js"]);
  assert.deepEqual(ls("skills"), ["apply", "build", "critique", "evolve", "fix", "iterate", "next", "parallel", "plan", "project", "prove", "retro", "undo"]);
  assert.deepEqual(ls("scripts"), ["flows-apply", "flows-pointer-check"]);
  // claude.ai refuses a plugin with a bin/ folder, and `claude plugin validate --strict` fails on it (12 v16.3).
  assert.equal(fs.existsSync(path.join(PLUGIN, "bin")), false, "the built flow tree has no bin/ dir");
  assert.ok(!fs.readdirSync(PLUGIN, { recursive: true }).some((f) => /(^|[\\/])bin$/.test(String(f))), "no bin/ folder anywhere in the tree");
  assert.ok(!ls("agents").includes("verifier.md"), "the verifier stays in the memory plugin");
  for (const f of ["README.md", "LICENSE", "NOTICE", ".claude-plugin/plugin.json", ".claude-plugin/icon.png", "hooks/hooks.json", "server/flows.mjs", "server/package.json"]) assert.ok(fs.existsSync(path.join(PLUGIN, f)), f);
  const pj = JSON.parse(fs.readFileSync(path.join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(pj.name, "flow");
  assert.match(pj.description, /^agent-daemon-memory flows: /);
  if (process.platform !== "win32") for (const b of ls("scripts")) assert.ok(fs.statSync(path.join(PLUGIN, "scripts", b)).mode & 0o111, `${b} is executable`);
  assert.match(fs.readFileSync(path.join(PLUGIN, "README.md"), "utf8"), /screening, not a sandbox/);
  assert.match(fs.readFileSync(path.join(PLUGIN, "README.md"), "utf8"), /core\.filemode=false/);
  const mk = JSON.parse(fs.readFileSync(path.join(out, "claude-code", ".claude-plugin", "marketplace.json"), "utf8"));
  assert.deepEqual(mk.plugins.map((p) => p.name), ["agent-daemon-memory", "flow"], "one marketplace, memory first");
  assert.equal(mk.name, "agent-daemon", "no second marketplace");
});

test("hooks: the guard in exec form on the six tools, PostToolUse and PostToolUseFailure logging", () => {
  const h = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks;
  assert.deepEqual(Object.keys(h).sort(), ["PostToolUse", "PostToolUseFailure", "PreToolUse"]);
  assert.equal(FLOWS_GUARD_MATCHER, "Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell");
  for (const [ev, verb] of [["PreToolUse", "guard"], ["PostToolUse", "post"], ["PostToolUseFailure", "post"]]) {
    assert.equal(h[ev][0].matcher, FLOWS_GUARD_MATCHER);
    assert.deepEqual(h[ev][0].hooks[0].args, ["${CLAUDE_PLUGIN_ROOT}/server/flows.mjs", verb], ev);
    assert.equal(h[ev][0].hooks[0].command, "node");
  }
  assert.doesNotMatch(JSON.stringify(h), /Read|Grep|Glob/, "plain reading costs nothing");
});

test("the built server runs: context prints the grammar; guard is silent outside a run", () => {
  const env = { ...process.env, AD_ROOT: path.join(tmp, "ad"), HOME: tmp, USERPROFILE: tmp };
  const ctx = spawnSync(process.execPath, [path.join(PLUGIN, "server", "flows.mjs"), "context", "--host", "claude-code", "--project", tmp], { env, encoding: "utf8" });
  assert.equal(ctx.status, 0);
  assert.match(ctx.stdout, /^flows-context: 1\n/);
  assert.match(ctx.stdout, /\nhost-version: unknown\n/);
  const g = spawnSync(process.execPath, [path.join(PLUGIN, "server", "flows.mjs"), "guard"], { env, input: JSON.stringify({ session_id: "s", agent_id: "a", tool_name: "Bash", tool_input: { command: "rm -rf /" } }), encoding: "utf8" });
  assert.equal(g.status, 0);
  assert.equal(g.stdout, "");
  if (process.platform !== "win32") {
    const pc = spawnSync(path.join(PLUGIN, "scripts", "flows-pointer-check"), ["--run", "r251128-abcd", "--root", tmp], { env, encoding: "utf8" });
    assert.equal(pc.status, 3);
    assert.match(pc.stdout, /^flows-pointer-check: no/);
  }
});

const treeHash = (dir) => {
  const h = crypto.createHash("sha256");
  for (const f of fs.readdirSync(dir, { recursive: true }).map(String).sort()) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) h.update(f).update(fs.readFileSync(p));
  }
  return h.digest("hex");
};

test("one marketplace, two plugins: flow depends on memory, versions agree, memory's own tree is unchanged by it", () => {
  assert.ok(!TARGETS.includes("flows-packs"), "the packs build alone");
  assert.throws(() => build({ out: path.join(tmp, "mix"), targets: ["claude-code", "flows-packs"] }), /builds alone/);
  const pkgVersion = JSON.parse(fs.readFileSync(new URL("../package/package.json", import.meta.url), "utf8")).version;
  const mk = JSON.parse(fs.readFileSync(path.join(out, "claude-code", ".claude-plugin", "marketplace.json"), "utf8"));
  const pj = JSON.parse(fs.readFileSync(path.join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8"));
  const want = [{ name: "agent-daemon-memory", version: flowsDependencyRange(pkgVersion) }];
  assert.equal(VERSION, pkgVersion);
  assert.equal(pj.version, pkgVersion, "plugin.json carries the package version");
  assert.equal(mk.plugins.find((p) => p.name === "flow").version, pkgVersion, "the marketplace entry too");
  assert.equal(mk.plugins.find((p) => p.name === "agent-daemon-memory").version, pkgVersion);
  assert.deepEqual(pj.dependencies, want);
  assert.deepEqual(mk.plugins.find((p) => p.name === "flow").dependencies, want);
  assert.equal(flowsDependencyRange("3.4.0"), ">=3.4.0-0 <4", "12 M-D2: the range at the release");
  // node-semver rules (no includePrerelease), as the S-TAG spike measured them on Claude Code 2.1.337:
  // the range accepts the shipped beta and the release, and rejects the next major and an older line.
  const rangeOf = (r) => ({ lo: r.match(/^>=(\d+)\.(\d+)\.(\d+)-0 <(\d+)$/)?.slice(1, 5).map(Number) });
  const satisfies = (v, r) => {
    const { lo } = rangeOf(r);
    const m = /^(\d+)\.(\d+)\.(\d+)(-[\w.]+)?$/.exec(v);
    if (!lo || !m) return false;
    const [a, b, c] = [m[1], m[2], m[3]].map(Number);
    if (a >= lo[3]) return false;
    if (m[4] && !(a === lo[0] && b === lo[1] && c === lo[2])) return false; // a prerelease only on the floor's own tuple
    return [a, b, c].join(".") === [lo[0], lo[1], lo[2]].join(".") || a > lo[0] || (a === lo[0] && (b > lo[1] || (b === lo[1] && c > lo[2])));
  };
  const range = flowsDependencyRange("3.4.0");
  for (const ok of ["3.4.0-beta.1", "3.4.0-rc.2", "3.4.0", "3.4.7", "3.9.1"]) assert.ok(satisfies(ok, range), `${ok} satisfies ${range}`);
  for (const no of ["4.0.0", "4.0.0-beta.1", "3.3.9", "3.5.0-beta.1"]) assert.ok(!satisfies(no, range), `${no} does not satisfy ${range}`);
  for (const r of [flowsDependencyRange(pkgVersion), range]) assert.doesNotMatch(r, /\^|~/, "no caret or tilde range: a prerelease fails it (S-TAG)");
  const memHooks = fs.readFileSync(path.join(out, "claude-code", "plugins", "agent-daemon-memory", "hooks", "hooks.json"), "utf8");
  assert.doesNotMatch(memHooks, /flows/);
  const memServer = path.join(out, "claude-code", "plugins", "agent-daemon-memory", "server");
  assert.equal(fs.existsSync(path.join(memServer, "src", "flows")), false, "memory's server carries no flows code");
  const b = path.join(tmp, "mem-b");
  build({ out: b, targets: ["claude-code"] });
  assert.equal(treeHash(path.join(out, "claude-code", "plugins", "agent-daemon-memory")), treeHash(path.join(b, "claude-code", "plugins", "agent-daemon-memory")));
  const legacy = path.join(tmp, "legacy");
  build({ out: legacy, targets: ["claude-code"], hookForm: "string" });
  assert.equal(fs.existsSync(path.join(legacy, "claude-code", "plugins", "flow")), false, "the shell-form marketplace carries memory only");
});

test("the paste block (v15.2): -C wildcard templates, the default-mode Edit/Write pair, the workflows, the scripts/ path rule", () => {
  const T = "/home/u/proj";
  const d = pasteBlock({ T, root: "/home/u/.agent-daemon", pluginRoot: "/home/u/.claude/plugins/flow" });
  const r = d.rules;
  assert.ok(r.includes('Bash(git -C "/home/u/proj/.claude/worktrees/flows-*" status --porcelain)'));
  assert.ok(r.includes("Edit(//home/u/proj/.claude/worktrees/**)") && r.includes("Write(//home/u/proj/.claude/worktrees/**)"));
  for (const p of ["build", "iterate", "critique", "parallel", "fix", "project"]) assert.ok(r.includes(`Workflow(flow:${p}-run)`), p);
  assert.ok(r.includes('Bash("/home/u/.claude/plugins/flow/scripts/flows-pointer-check" --run *)'), "the pointer check by the plugin's absolute path, not a bare name or a `*/` prefix");
  assert.ok(!r.some((x) => /^Bash\(flows-pointer-check/.test(x)), "no bare-name rule: there is no bin/ on PATH");
  // a run applies its own result once its checks pass, so that line and the run-state lines don't prompt; by absolute path only
  assert.ok(r.includes('Bash("/home/u/.claude/plugins/flow/scripts/flows-apply" *)') && r.includes('Bash(node "/home/u/.claude/plugins/flow/server/flows.mjs" state *)'));
  assert.ok(!pasteBlock({ T, pluginRoot: null }).rules.some((x) => /flows-apply|flows\.mjs/.test(x)), "no plugin path: the rules are left out");
  assert.ok(!r.some((x) => /^Bash\(cd [^)]*&& git/.test(x)), "never cd … && git");
  assert.ok(!r.some((x) => /^Bash\(env GIT_INDEX_FILE=[^ ]*:\*\)$|^Bash\(env:\*\)$/.test(x)), "never a prefix rule after env GIT_INDEX_FILE=");
  assert.ok(r.filter((x) => x.startsWith("Bash(") && x.includes(" git ")).every((x) => /git -C "/.test(x)));
  const ae = pasteBlock({ T, mode: "acceptEdits" }).rules;
  assert.ok(!ae.some((x) => /^(Edit|Write)\(/.test(x)), "acceptEdits needs no path pair");
  assert.equal(pasteBlock({ T: "C:\\Users\\u\\proj" }).rules.find((x) => x.startsWith("Edit(")), "Edit(//c/Users/u/proj/.claude/worktrees/**)");
  assert.match(d.text, /permissions/);
  assert.throws(() => pasteBlock({ T: '/x"y' }));
});

test("the paste block's snapshot rules match the lines the guard allows", () => {
  const T = "/home/u/proj";
  const W = `${T}/.claude/worktrees/flows-r251128-abcd`;
  const rules = pasteBlock({ T }).rules.filter((x) => x.startsWith("Bash("));
  const toRe = (rule) => new RegExp("^" + rule.slice(5, -1).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  const lines = snapshotLines({ root: W, meta: `${W}/.flows-meta`, runId: "r251128-abcd", name: "end-1", parent: "a".repeat(40) }).fill("b".repeat(40), "c".repeat(40));
  const ctx = { writeRoots: [W], readRoots: [], meta: `${W}/.flows-meta`, tmp: null, protect: [T], home: "/home/u", platform: "linux", runId: "r251128-abcd", real: (p) => p, toolchain: [] };
  for (const l of lines) {
    assert.ok(rules.some((r) => toRe(r).test(l)), `no rule covers ${l}`);
    assert.equal(screenBash(l, ctx), null, l);
  }
});

test("server status --allow prints the block; anything else is F1c's", () => {
  const srv = path.join(PLUGIN, "server", "flows.mjs");
  const ok = spawnSync(process.execPath, [srv, "status", "--allow", "--project", tmp], { encoding: "utf8" });
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /Workflow\(flow:iterate-run\)/);
  const no = spawnSync(process.execPath, [srv, "status"], { encoding: "utf8" });
  assert.equal(no.status, 2);
});
