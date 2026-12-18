// Follow-up to the self-protect review: the dialog of every loosening says plainly what to do if you didn't ask for it; sealRecord
// never makes a key; setup's tool.before entry still stops a Read of the signing key, and the plugin's entry doesn't run beside it.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EventEmitter } from "node:events";
import { refMs } from "../testkit/timing.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-secdlg-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEAL = await import("../src/security/user-seal.mjs");
const GATE = await import("../src/security/user-only.mjs");
const DLG = await import("../src/memory/dialog-code.mjs");
const SW = await import("../src/hooks/self-protect-switch.mjs");
const { protectMain, writeOff } = await import("../src/memory/protect-cli.mjs");
const { registerAdRoot } = await import("../src/security/ad-roots.mjs");
const { testReviewToken } = await import("../testkit/memory-trust.mjs");

let n = 0;
function fresh() {
  const home = path.join(TMP, `h-${++n}`);
  const root = path.join(home, ".agent-daemon");
  const proj = path.join(home, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  return { home, root, proj };
}

const WARNING = "If you didn't just ask for this yourself, don't type the code: an agent may be trying to turn off a safety check.";

test("the dialog text of a loosening says plainly: if you didn't just ask for this, don't type the code", () => {
  assert.equal(DLG.DIALOG_TEXTS.loosening, WARNING);
  const tools = { linux: { displayEnv: { DISPLAY: ":0" }, exists: () => true }, darwin: {}, win32: { powershell: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", windowsDir: "C:\\Windows" } };
  for (const [platform, t] of Object.entries(tools)) {
    const how = DLG.dialogCommand(platform, t);
    assert.ok(how, platform);
    assert.ok(how.input("731904", WARNING).includes(WARNING), `${platform}: the warning is in the dialog`);
    assert.ok(how.input("731904", WARNING).includes("731904"), `${platform}: and the code`);
    // The review's own dialog (accepting notes) is unchanged: no warning about turning off a safety check.
    assert.ok(!how.input("731904").includes("safety check"), `${platform}: no warning without one`);
  }
  // (The dialogs keep their one button: closing one doesn't abort the flow, which still waits for the code. The text says not to type it.)
  assert.match(DLG.dialogCommand("darwin").input("1", WARNING), /buttons \{"OK"\}/);
});

test("confirmByDialog hands the warning to the dialog's stdin, never a command line", async () => {
  let stdin = "";
  let argv = [];
  const spawn = (cmd, args) => {
    argv = [cmd, ...args];
    const child = new EventEmitter();
    child.stdin = { on() {}, end: (s) => { stdin = s; } };
    child.kill = () => {};
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  const r = await DLG.confirmByDialog({ ask: async () => "123456", found: { verdict: "terminal" }, warning: WARNING, platform: "darwin", spawn, code: "123456", out: () => {} });
  assert.equal(r.ok, true);
  assert.ok(stdin.includes(WARNING));
  assert.ok(!argv.join(" ").includes(WARNING) && !argv.join(" ").includes("123456"));
});
test("every loosening action passes the warning to its dialog: protect off, verify config loosening, registering a root", async () => {
  const seen = [];
  const dialog = async (a) => (seen.push(a.warning), { ok: true });
  // the shared gate (verify config, registerAdRoot)
  const base = { env: {}, isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog, out: () => {} };
  assert.equal((await GATE.userOnlyConfirm(base)).ok, true);
  const c = fresh();
  const other = path.join(TMP, `reg-${n}`);
  fs.mkdirSync(other);
  assert.equal((await registerAdRoot(other, { ...base, env: { HOME: c.home }, homedir: () => c.home })).ok, true);
  // protect off
  const code = await protectMain(["off", "--until-resume"], { out: () => {}, env: {}, isTTY: () => true, root: c.root, now: new Date(), command: (v) => `ad ${v}`, token: async () => ({ token: testReviewToken() }), ancestry: () => ({ verdict: "terminal" }), dialog });
  assert.equal(code, 0);
  assert.deepEqual(seen, [WARNING, WARNING, WARNING]);
});

test("the docs show the same sentence", () => {
  for (const f of ["security.md", "rules.md"]) {
    assert.ok(fs.readFileSync(path.join(RUNTIME, "docs", f), "utf8").replace(/\s+/g, " ").includes(WARNING), f);
  }
});

test("sealRecord reads the key and never makes one: only setup and the user-only paths call ensureSealKey", async () => {
  const c = fresh();
  assert.throws(() => SEAL.sealRecord({ v: 1 }, SEAL.SEAL_PURPOSE.protectOff, { root: c.root }), /no signing key/);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false, "nothing was made");
  assert.equal(SEAL.verifySealed({ v: 1, mac: "0".repeat(64) }, SEAL.SEAL_PURPOSE.protectOff, { root: c.root }), false);
  // `protect on` (anyone may run it) makes no key and writes no epoch.
  const lines = [];
  assert.equal(await protectMain(["on"], { out: (l) => lines.push(l), env: {}, isTTY: () => true, root: c.root, command: (v) => `ad ${v}` }), 0);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false);
  assert.deepEqual(fs.readdirSync(path.join(c.root, "memory")), []);
  // The user-only paths make it: `protect off`, and a verify loosening.
  writeOff({ root: c.root, until: null, now: new Date() });
  assert.equal(SEAL.readSealKey(c.root)?.length, 64);
  assert.equal(SW.readSwitch({ root: c.root }).off, true);
  const d = fresh();
  const VS = await import("../src/verify/settings.mjs");
  const { userProof } = await import("../testkit/sealed-settings.mjs");
  assert.equal(VS.setVerifySetting("guard", "on", { env: { AD_ROOT: d.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }) }), "on");
  assert.equal(fs.existsSync(SEAL.keyPath(d.root)), false, "a write that only tightens makes no key");
  assert.equal(VS.setVerifySetting("guard", "off", { env: { AD_ROOT: d.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }), proof: await userProof() }), "off");
  assert.equal(SEAL.readSealKey(d.root)?.length, 64, "a loosening, past the gate, makes it");
  assert.equal(VS.verifySetting("guard", { env: { AD_ROOT: d.root } }), "off");
});

// ---- setup's tool.before entry and the plugin's -------------------------------------------------------------------

test("setup's tool.before entry stops a Read of wrapup.key (when a host routes the call to it), and the plugin's entry doesn't run beside it", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  const claudeDir = path.join(c.home, ".claude-cfg");
  fs.mkdirSync(claudeDir, { recursive: true });
  const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root, CLAUDE_CONFIG_DIR: claudeDir, CLAUDE_PROJECT_DIR: c.proj };
  delete env.NODE_TEST_CONTEXT;
  delete env.AD_TOOL_SHELL;
  const HOOK = path.join(RUNTIME, "bin", "hook.mjs");
  const run = (args, payload) => {
    const r = spawnSync(process.execPath, [HOOK, "tool.before", "--host", "claude-code", ...args], { input: JSON.stringify({ session_id: "s", cwd: c.proj, hook_event_name: "PreToolUse", ...payload }), env, encoding: "utf8", timeout: 20_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : {};
  };
  const decision = (o) => o?.hookSpecificOutput?.permissionDecision ?? "allow";
  const key = path.join(c.root, "memory", "wrapup.key");
  const read = { tool_name: "Read", tool_input: { file_path: key } };
  const ok = { tool_name: "Read", tool_input: { file_path: path.join(c.proj, "a.txt") } };
  // Setup's own entry (no --plugin) judges a Read it is given: the key is stopped, another file isn't.
  assert.equal(decision(run([], read)), "deny");
  assert.equal(decision(run([], ok)), "allow");
  // The plugin's matcher doesn't name the reading tools, so its entry is never started for them: no second check on that call.
  const hooks = JSON.parse(fs.readFileSync(path.join(RUNTIME, "plugins", "agent-daemon-memory", "hooks", "hooks.json"), "utf8"));
  const re = new RegExp(hooks.hooks.PreToolUse[0].matcher);
  for (const t of ["Read", "Grep", "Glob"]) assert.equal(re.test(t), false, t);
  // With setup's entry installed, the plugin's copy passes through for the calls both name (the shell and the write tools): one decision.
  fs.writeFileSync(path.join(claudeDir, "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit", hooks: [{ type: "command", command: "node", args: [HOOK, "tool.before"], timeout: 5 }] }] } }));
  const sw = { tool_name: "Write", tool_input: { file_path: path.join(c.root, "memory", "self-protect-off.json"), content: "{}" } };
  const bash = { tool_name: "Bash", tool_input: { command: `echo x > ${path.join(c.root, "verify", "settings.json")}` } };
  for (const call of [sw, bash]) {
    assert.deepEqual(run(["--plugin"], call), {}, `the plugin passes through: ${call.tool_name}`);
    assert.equal(decision(run([], call)), "deny", `setup's entry decides: ${call.tool_name}`);
  }
  // Alone, the plugin's entry is the one check on those calls.
  fs.rmSync(path.join(claudeDir, "settings.json"));
  for (const call of [sw, bash]) assert.equal(decision(run(["--plugin"], call)), "deny", `plugin alone: ${call.tool_name}`);
});

// ---- one creator for wrapup.key ---------------------------------------------------------------------------------------

test("ensureSealKey makes the key once, whoever races: no empty or half-written key is ever read", async () => {
  const { spawn } = await import("node:child_process");
  const c = fresh();
  const code = `import { ensureSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; console.log(ensureSealKey(process.argv[1]));`;
  const runOne = () => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code, c.root], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", (status) => resolve({ status, out: out.trim() }));
  });
  const all = await Promise.all(Array.from({ length: 12 }, runOne));
  for (const r of all) assert.equal(r.status, 0);
  const keys = new Set(all.map((r) => r.out));
  assert.equal(keys.size, 1, "every racer got the same key");
  const [key] = keys;
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(SEAL.keyPath(c.root), "utf8").trim(), key);
  assert.deepEqual(fs.readdirSync(path.join(c.root, "memory")), ["wrapup.key"], "no temp file left");
});

test("the shared creator waits for a file that is there but still empty (a writer in between) instead of taking it as the value", async () => {
  const { spawn } = await import("node:child_process");
  const { readOrCreate } = await import("../src/security/read-or-create.mjs");
  const c = fresh();
  const file = path.join(c.root, "memory", "late.key");
  const ready = path.join(c.root, "memory", "late.ready");
  fs.writeFileSync(file, "");
  const want = "ab".repeat(32);
  // Another process fills it in a moment after it says it is up (so a slow start can't make this flaky); this call blocks until it has.
  const child = spawn(process.execPath, ["-e", `const fs = require("node:fs"); fs.writeFileSync(${JSON.stringify(ready)}, ""); setTimeout(() => fs.writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(want)}), 120)`], { stdio: "ignore" });
  for (let i = 0; i < 400 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(fs.existsSync(ready), "the writer started");
  const got = readOrCreate(file, () => { throw new Error("must not make a second value"); });
  assert.equal(got, want);
  await new Promise((r) => child.on("close", r));
});

test("wrapup's signer and the user-seal use the same creator and format: one key between them", async () => {
  const c = fresh();
  const code = `import { signJson } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "wrapup", "sign.mjs")).href)}; import { readSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; signJson({ a: 1 }); console.log(readSealKey(process.env.AD_ROOT));`;
  const e = { ...process.env, AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: e, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^[0-9a-f]{64}$/, "the key sign.mjs made is one user-seal reads");
  assert.equal(fs.readFileSync(SEAL.keyPath(c.root), "utf8").trim(), r.stdout.trim());
});

// ---- the hook path stays light --------------------------------------------------------------------------------------------

test("tool.before loads neither the ancestry probe, the dialog code nor the user-only gate (they belong to the user-only CLI actions)", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  const log = path.join(c.home, "loaded.txt");
  const loader = path.join(c.home, "trace.mjs");
  fs.writeFileSync(loader, `import { registerHooks } from "node:module"; import fs from "node:fs";\nregisterHooks({ resolve(s, c, next) { const r = next(s, c); fs.appendFileSync(${JSON.stringify(log)}, r.url + "\\n"); return r; } });\n`);
  const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root };
  delete env.NODE_TEST_CONTEXT;
  delete env.AD_TOOL_SHELL;
  for (const command of ["ls -la", `echo x > ${c.root}/verify/settings.json`, "git status"]) {
    fs.rmSync(log, { force: true });
    const r = spawnSync(process.execPath, ["--import", `file://${loader}`, path.join(RUNTIME, "bin", "hook.mjs"), "tool.before", "--host", "claude-code"], { input: JSON.stringify({ session_id: "s", cwd: c.proj, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } }), env, encoding: "utf8", timeout: 30_000 });
    assert.equal(r.status, 0, r.stderr);
    const loaded = fs.readFileSync(log, "utf8");
    for (const heavy of ["memory/ancestry.mjs", "memory/dialog-code.mjs", "security/user-only.mjs"]) assert.ok(!loaded.includes(heavy), `${command}: ${heavy} was loaded`);
  }
});

test("an adversarial 1 MB line is scanned in about 200 ms (linear in its size, whatever the runner) and judged in a few seconds at most: no check scales superlinearly", async () => {
  const { selfProtect, oversizeScan } = await import("../src/hooks/self-protect.mjs");
  const { selfProtectTriggered } = await import("../src/hooks/tool-before.mjs");
  const c = fresh();
  const call = (command) => ({ tool_name: "Bash", tool_input: { command }, cwd: c.proj, session_id: "s" });
  const judge = (command) => selfProtect(call(command), { host: "claude", platform: process.platform === "win32" ? "win32" : "linux", home: c.home, root: c.root, folders: [], env: {} });
  const rep = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  // The limits are for a machine as fast as the one this was written on; a slower one (a shared CI runner) gets them scaled by how much slower
  // a plain linear pass over a megabyte runs there (about 27 ms here).
  const refOnce = refMs;
  // (Measured again for each shape: a parallel test run's load comes and goes.)
  // (A Windows runner is slower at regex passes over a megabyte than at the plain pass the reference is: this test is about growth, not the runner.)
  const slack = process.platform === "win32" ? 2.5 : 1;
  let scale = 1;
  let worstPs = 0;
  const shapes = {
    "one run": (n) => "x".repeat(n), "spaces": (n) => " ".repeat(n), "a b": (n) => rep("a ", n), "a line, repeated": (n) => rep("echo hi; ls -la /tmp/some/where && cat file | grep foo\n", n),
    "sh": (n) => rep("sh ", n), "git": (n) => rep("git ", n), "git -c": (n) => rep("git -c a=b ", n), "curl": (n) => rep("curl -x ", n), "wget": (n) => rep("wget a ", n), "tar": (n) => rep("tar ", n),
    "$(": (n) => rep("$(", n), "quotes": (n) => rep("'\"", n), "backslash-newline": (n) => rep("\\\n", n), "agent-": (n) => rep("agent-", n), ".agent-d": (n) => rep(".agent-d", n),
    "settings": (n) => rep("settings-json.", n), "settings (bare)": (n) => rep("settings", n), "wrapup.": (n) => rep("wrapup.", n), "$a": (n) => rep("$a", n), "> ": (n) => rep("> ", n), "cd ": (n) => rep("cd ", n), "heredoc": (n) => rep("<<EOF\n", n),
    "assignments": (n) => rep("a=b ", n), "echo lines": (n) => rep("echo hi\n", n), "newlines": (n) => "\n".repeat(n), "newline, blank, tab": (n) => rep("\n \t", n), "newline, space": (n) => rep("\n ", n), "; and blank lines": (n) => rep(";\n\n", n), "if lines": (n) => rep("if x; then\n", n), "do lines": (n) => rep("do x\n", n), ";if": (n) => rep(";if ", n), "sudo run": (n) => rep("sudo ", n), "! run": (n) => rep("! ", n), "wrapper lines": (n) => rep("sudo env x\n", n), "separators": (n) => rep(";", n), "groups": (n) => rep("(", n), "& (": (n) => rep("& (", n), "'a'+'b'": (n) => rep("'a'+'b' ", n), "~/": (n) => rep("~/", n), "{a,b}": (n) => rep("{a,b}", n),
  };
  const best = (f, runs = 3) => Math.min(...Array.from({ length: runs }, () => { const t = performance.now(); f(); return performance.now() - t; }));
  for (const [label, make] of Object.entries(shapes)) {
    const command = `git push --force origin ${make(1024 * 1024)}`;
    const refBefore = refOnce();
    const scan = best(() => oversizeScan(command, false), 6); // (the minimum of six: a load burst that spans three runs is rare)
    // The same shape at a quarter of the size, timed in the same second: a scan that is linear takes about four times as long at 1 MB, one that is
    // quadratic sixteen times. (The plain reference pass below costs about the same on every runner, but a shape like backslash-newline makes half a million regex
    // matches and a runner's allocator and GC can make that several times dearer than the reference says: 277 ms on a runner where the reference said 1x.)
    const quarter = best(() => oversizeScan(`git push --force origin ${make(256 * 1024)}`, false), 6);
    // PowerShell has a test of its own (the call operator after a newline): a run of blank lines was quadratic in it
    const psScan = best(() => oversizeScan(command, true), 6);
    // (The limit comes from a reference taken right before and right after the timing: a load that comes and goes during it counts.)
    scale = Math.max(1, refBefore / 30, refOnce() / 30) * slack;
    // Linear growth passes whatever the runner's speed (4x the quarter-size time, with room for noise: 6x); a quadratic pass is 16x and at 1 MB far over the
    // absolute limit too, which is what the old assertion was, and stays as the floor for the shapes cheap enough that a ratio of two small times is noise.
    const limit = Math.max(200 * scale, 6 * quarter);
    assert.ok(scan < limit, `${label}: the scan took ${scan.toFixed(0)} ms at 1 MB, ${quarter.toFixed(0)} ms at 256 KB (limit ${limit.toFixed(0)}: 200 ms x ${scale.toFixed(1)}, or 6x the quarter-size time)`);
    // The PowerShell scan is the plain scan plus a regex pass of its own, so it is judged against the plain scan of the same line timed in the same
    // second (a slow runner slows both), with a floor of 300 ms for the fixed cost: 205-220 ms on a shared ubuntu runner failed the old 200 ms.
    // A quadratic pass (the blank-line regex) takes seconds to minutes at 1 MB, far over either.
    const psLimit = Math.max(300 * scale, 2.5 * scan + 50 * scale);
    worstPs = Math.max(worstPs, psScan / psLimit);
    assert.ok(psScan < psLimit, `${label}: the PowerShell scan took ${psScan.toFixed(0)} ms (the plain scan ${scan.toFixed(0)} ms, limit ${psLimit.toFixed(0)})`);
    const trig = best(() => selfProtectTriggered(call(command)));
    assert.ok(trig < 200 * scale, `${label}: the fast path took ${trig.toFixed(0)} ms`);
    const whole = Math.min(...[0, 1].map(() => { const t = performance.now(); judge(command); return performance.now() - t; }));
    assert.ok(whole < 4000 * scale, `${label}: the whole check took ${whole.toFixed(0)} ms`);
  }
  process.stdout.write(`# PowerShell scan: at most ${(worstPs * 100).toFixed(0)}% of its limit\n`);
  // A command of ordinary size runs the trigger regexes: linear enough up to the gate (4 KB), and past it the fast path says "check" without them.
  for (const [label, make] of Object.entries(shapes)) {
    const trig = best(() => selfProtectTriggered(call(make(4 * 1024))));
    assert.ok(trig < 200 * scale, `${label}: the fast path at 4 KB took ${trig.toFixed(0)} ms`);
    const parse = best(() => judge(`git push ${make(60 * 1024)}`));
    assert.ok(parse < 1000 * scale, `${label}: the full parse of 60 KB took ${parse.toFixed(0)} ms`);
  }
  // What it decides stays what it was: a path denies, a name or a write or an exec asks, a plain long read passes.
  assert.equal(judge(`${"x ".repeat(300000)} cat ${c.root}/memory/wrapup.key`)?.decision, "deny");
  assert.equal(judge(`${"x ".repeat(300000)} | sh`)?.decision, "ask");
  assert.equal(judge(`${"x ".repeat(300000)} && git checkout -- f`)?.decision, "ask");
  assert.equal(judge(`${"x ".repeat(300000)}`), null);
});

test("the shared creator: a zero-byte key self-heals on the user-only path, the folder is private, no hard links falls back to an exclusive open, fsx is passed through", async () => {
  const { readOrCreate } = await import("../src/security/read-or-create.mjs");
  const c = fresh();
  // A zero-byte key (a dead writer's): ensureSealKey (user-only) replaces it whole; a plain reader gets an error, not an empty key or a rewrite.
  const file = SEAL.keyPath(c.root);
  fs.writeFileSync(file, "");
  assert.throws(() => readOrCreate(file, () => "ab".repeat(32)), /is empty/);
  assert.equal(fs.readFileSync(file, "utf8"), "", "a reader doesn't rewrite it");
  assert.equal(SEAL.readSealKey(c.root), null);
  const healed = SEAL.ensureSealKey(c.root);
  assert.match(healed, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(file, "utf8").trim(), healed);
  assert.equal(SEAL.ensureSealKey(c.root), healed, "and it is the key from then on");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["wrapup.key"]);
  // The folder it makes is 0700 (POSIX).
  if (process.platform !== "win32") {
    const d = path.join(TMP, `fresh-dir-${n}`, "memory");
    SEAL.ensureSealKey(path.dirname(d));
    assert.equal(fs.statSync(d).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(d, "wrapup.key")).mode & 0o077, 0, "the key is private");
  }
  // No hard links on this file system: the exclusive open, and the first writer still wins.
  const d2 = fresh();
  const noLinks = { ...fs, linkSync: () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } };
  const k1 = SEAL.ensureSealKey(d2.root, { fsx: noLinks });
  assert.match(k1, /^[0-9a-f]{64}$/);
  assert.equal(SEAL.ensureSealKey(d2.root, { fsx: noLinks }), k1);
  const second = readOrCreate(SEAL.keyPath(d2.root), () => "cd".repeat(32), { fsx: noLinks });
  assert.equal(second, k1, "an existing key is never replaced");
  // fsx reaches every call: a stand-in that records them sees the reads and the writes.
  const seen = new Set();
  const spy = new Proxy(fs, { get: (t, k) => (typeof t[k] === "function" ? (...a) => (seen.add(k), t[k](...a)) : t[k]) });
  SEAL.ensureSealKey(fresh().root, { fsx: spy });
  for (const call of ["lstatSync", "readFileSync", "mkdirSync", "openSync", "writeSync", "fsyncSync", "closeSync", "linkSync", "rmSync"]) assert.ok(seen.has(call), `fsx saw ${call}`);
});

test("the wrap-up signer and the seal's creator racing on one fresh root agree on one key (both use the shared creator)", async () => {
  const { spawn } = await import("node:child_process");
  const c = fresh();
  const sign = `import { signJson } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "wrapup", "sign.mjs")).href)}; import { readSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; signJson({ a: 1 }); console.log(readSealKey(process.env.AD_ROOT));`;
  const ensure = `import { ensureSealKey } from ${JSON.stringify(pathToFileURL(path.join(RUNTIME, "src", "security", "user-seal.mjs")).href)}; console.log(ensureSealKey(process.env.AD_ROOT));`;
  const env = { ...process.env, AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  delete env.NODE_TEST_CONTEXT;
  const one = (code) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("error", reject);
    p.on("close", (status) => resolve({ status, out: out.trim() }));
  });
  const all = await Promise.all([sign, ensure, sign, ensure, sign, ensure, sign, ensure].map(one));
  for (const r of all) assert.equal(r.status, 0);
  assert.equal(new Set(all.map((r) => r.out)).size, 1);
  assert.match(all[0].out, /^[0-9a-f]{64}$/);
});

test("trusting a repo's commands takes the user-only gate's proof (grantFingerprints, grantRepoTrust), as a verify loosening does", async () => {
  const { grantFingerprints, grantRepoTrust } = await import("../src/verify/repo-trust.mjs");
  const { userProof } = await import("../testkit/sealed-settings.mjs");
  const c = fresh();
  const env = { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home };
  assert.throws(() => grantFingerprints("/some/repo", ["fp1"], { env }), /user's decision.*proof/s);
  assert.throws(() => grantFingerprints("/some/repo", ["fp1"], { env, proof: {} }), /proof/, "a proof nobody issued");
  assert.throws(() => grantRepoTrust({ root: "/some/repo", items: [{ fp: "fp1" }] }, { env }), /proof/);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false, "nothing was made without the proof");
  grantFingerprints("/some/repo", ["fp1"], { env, proof: await userProof() });
  assert.equal(SEAL.readSealKey(c.root)?.length, 64, "past the gate the grant makes the key");
  grantRepoTrust({ root: "/some/repo", items: [{ fp: "fp2" }] }, { env, proof: await userProof() });
});
