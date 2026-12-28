// The user's own settings (from the 9 Dec 2026 audit): the verify settings are sealed with the install's secret, the shared
// user-only gate looks above the process, AD_ROOT inside a repository is ignored, and an env var can only tighten.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { userProof } from "../testkit/sealed-settings.mjs";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-secsp-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "AD_VERIFY_GUARD", "AD_VERIFY_STOPCHECK", "AD_VERIFY_MODE"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEAL = await import("../src/security/user-seal.mjs");
const { registerAdRoot } = await import("../src/security/ad-roots.mjs");
const { trustedHome } = await import("../src/ad-root.mjs");
const GATE = await import("../src/security/user-only.mjs");
const VS = await import("../src/verify/settings.mjs");

let n = 0;
/** A fresh home with ad's root in it, and a project folder beside it. */
function fresh() {
  const home = path.join(TMP, `h-${++n}`);
  const root = path.join(home, ".agent-daemon");
  const proj = path.join(home, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(path.join(root, "verify", "slug"), { recursive: true });
  fs.mkdirSync(path.join(root, "flows"), { recursive: true });
  fs.mkdirSync(path.join(root, "engine"), { recursive: true });
  fs.mkdirSync(path.join(root, "projects", "p1"), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  return { home, root, proj, vs: path.join(root, "verify", "settings.json") };
}

const POSIX = { skip: process.platform === "win32" };
const T0 = Date.parse("2026-12-09T10:00:00.000Z");

// ---- the verify settings ---

test("the verify settings: an unsigned file can't loosen the guard or the Stop check; `verify config` seals; a write launders nothing", async () => {
  const c = fresh();
  const env = { AD_ROOT: c.root };
  const agent = { interactive: true, ancestry: () => ({ verdict: "agent", agent: "claude" }) };
  const user = { interactive: true, ancestry: () => ({ verdict: "terminal", root: "alacritty" }) };
  const put = (rec) => fs.writeFileSync(c.vs, JSON.stringify(rec));
  // Forged: the audit's file.
  put({ guard: "off", stopcheck: "off", recorder: "on" });
  assert.equal(VS.verifySetting("guard", { env }), "on");
  assert.equal(VS.stopcheckSetting({ env }), "block");
  assert.equal(VS.verifySetting("recorder", { env }), "on", "the recorder grants nothing: it stays");
  assert.equal(VS.settingsFileNote({ env }), "unsigned");
  put({ guard: "off", mac: "f".repeat(64) });
  assert.equal(VS.verifySetting("guard", { env }), "on");
  assert.equal(VS.settingsFileNote({ env }), "bad-seal");
  // An unsigned file that only says the defaults or tighter: no note.
  put({ guard: "on", stopcheck: "block" });
  assert.equal(VS.settingsFileNote({ env }), null);
  // The agent's `verify config`: loosening refused (an agent process above), the refusal says why.
  fs.rmSync(c.vs);
  assert.throws(() => VS.setVerifySetting("guard", "off", { env, ...agent }), /user's decision.*needs the code from the dialog/s, "no proof: the agent's loosening is refused");
  // (The parent-chain checks, and the dialog, are userOnlyConfirm's: an agent above never gets a proof. See test 6.)
  assert.equal((await GATE.userOnlyConfirm({ env: {}, isTTY: () => true, ancestry: agent.ancestry, dialog: async () => ({ ok: true }), out: () => {} })).ok, false);
  assert.throws(() => VS.setVerifySetting("stopcheck", "off", { env, ...agent }), /user's decision/);
  assert.throws(() => VS.setVerifySetting("stopcheck", "warn", { env, interactive: false }), /user's decision/);
  assert.throws(() => VS.setVerifySetting("guard", "off", { env: { ...env, AD_TOOL_SHELL: "1" }, ...user }), /user's decision/);
  assert.equal(fs.existsSync(c.vs), false, "nothing was written");
  // Tightening and the recorder stay free, and the file is sealed.
  assert.equal(VS.setVerifySetting("guard", "on", { env, ...agent }), "on");
  assert.equal(JSON.parse(fs.readFileSync(c.vs, "utf8")).guard, "on");
  // (No signing key yet, and a tightening makes none: the file is unsealed, which is enough for the defaults or tighter.)
  assert.equal(JSON.parse(fs.readFileSync(c.vs, "utf8")).mac, undefined);
  assert.equal(fs.existsSync(SEAL.keyPath(c.root)), false, "a write that only tightens makes no key");
  // The user's terminal: loosening works, is sealed, and counts.
  // The terminal verdict alone is not enough: the dialog code's proof comes with it.
  assert.throws(() => VS.setVerifySetting("guard", "off", { env, ...user }), /needs the code from the dialog/);
  assert.throws(() => VS.setVerifySetting("guard", "off", { env, ...user, proof: {} }), /needs the code from the dialog/, "a proof nobody issued");
  assert.equal(VS.setVerifySetting("guard", "off", { env, ...user, proof: await userProof() }), "off");
  assert.equal(VS.setVerifySetting("stopcheck", "warn", { env, ...user, proof: await userProof() }), "warn");
  assert.equal(VS.verifySetting("guard", { env }), "off");
  assert.equal(VS.stopcheckSetting({ env }), "warn");
  assert.equal(VS.settingsFileNote({ env }), null);
  // An edit by hand after the seal: the whole file stops counting for what it loosens.
  const sealed = JSON.parse(fs.readFileSync(c.vs, "utf8"));
  put({ ...sealed, stopcheck: "off" });
  assert.equal(VS.stopcheckSetting({ env }), "block");
  assert.equal(VS.verifySetting("guard", { env }), "on");
  // A write from the agent carries only what already counts: a forged guard=off is not laundered into a sealed file.
  put({ guard: "off", stopcheck: "off" });
  VS.setVerifySetting("recorder", "on", { env, ...agent });
  const after = JSON.parse(fs.readFileSync(c.vs, "utf8"));
  assert.equal(after.guard, undefined);
  assert.equal(after.stopcheck, undefined);
  assert.equal(VS.verifySetting("guard", { env }), "on");
  assert.equal(VS.stopcheckSetting({ env }), "block");
  // The settings seal and the switch's are separate purposes.
  assert.equal(SEAL.verifySealed(after, SEAL.SEAL_PURPOSE.protectOff, { root: c.root }), false);
});

// ---- the user-only gate ---

test("the shared user-only gate refuses an agent shell, no terminal, an agent above, and a chain it can't read", () => {
  const term = () => ({ verdict: "terminal", root: "alacritty" });
  const call = (o) => GATE.userOnlyRefusal({ env: {}, isTTY: () => true, ancestry: term, ...o });
  assert.equal(call({}), null);
  assert.match(call({ env: { AD_TOOL_SHELL: "1" } }), /agent's own shell/);
  assert.match(call({ isTTY: () => false }), /interactive terminal/);
  // `env -i` strips the marker and a pty supplies the terminal: the parent chain is what is left.
  assert.match(call({ ancestry: () => ({ verdict: "agent", agent: "claude" }) }), /a claude process is above/);
  assert.match(call({ ancestry: () => ({ verdict: "agent", agent: "opencode" }) }), /an? opencode process/);
  assert.match(call({ ancestry: () => ({ verdict: "unknown", why: "probe-failed" }) }), /couldn't be read/);
  assert.match(call({ ancestry: () => ({ verdict: "unknown", why: "no-host" }) }), /couldn't be read/);
  assert.match(call({ ancestry: () => undefined }), /couldn't be read/);
  // The cheap refusals pass a host the chain can't name (tmux, a wrapper): the dialog code is what decides, for every verdict.
  for (const verdict of [{ verdict: "terminal", root: "alacritty" }, { verdict: "editor", editor: "code" }, { verdict: "unknown", why: "script" }, { verdict: "unknown", why: "fresh-detached-terminal" }, { verdict: "unknown", why: "host systemd" }]) {
    assert.equal(call({ ancestry: () => verdict }), null, JSON.stringify(verdict));
  }
  assert.deepEqual(GATE.agentAncestor({ ancestry: () => ({ verdict: "agent", agent: "gemini" }) }), { agent: "gemini", determined: true, vouched: false });
  assert.equal(GATE.agentAncestor({ ancestry: () => ({ verdict: "unknown", why: "probe-failed" }) }).determined, false);
});

test("the real parent-chain walk finds a claude process above this one (a fake /proc)", async () => {
  const { classifyChain } = await import("../src/memory/ancestry.mjs");
  const node = (pid, ppid, name, cmd = name) => ({ pid, ppid, name, cmd, trusted: false });
  // verify.mjs under env -i under a shell under node running claude-code's cli.js under a terminal.
  const chain = [node(9, 8, "node"), node(8, 7, "env"), node(7, 6, "bash"), node(6, 5, "node", "node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js"), node(5, 1, "alacritty")];
  assert.deepEqual(classifyChain(chain), { verdict: "agent", agent: "claude" });
  assert.equal(classifyChain([node(9, 8, "node"), node(8, 7, "bash"), node(7, 1, "gemini")]).agent, "gemini");
});

// ---- AD_ROOT inside a repository; env only tightens ---

/** Run a snippet as a plain process: no node test runner in its environment, so no test escape. */
function plain(code, env = {}) {
  const e = outsideRunnerEnv({ home: env.HOME ?? fs.mkdtempSync(path.join(os.tmpdir(), "ad-plain-home-")), extra: env });
  delete e.AD_TOOL_SHELL;
  return execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: e, cwd: RUNTIME, encoding: "utf8" }).trim();
}

test("AD_ROOT is taken only when it is the default root or one the user registered; a planted root brings no key of its own", POSIX, async () => {
  const c = fresh();
  const evil = path.join(TMP, `evil-${n}`, "root");
  fs.mkdirSync(path.join(evil, "memory"), { recursive: true });
  const other = path.join(TMP, `reg-${n}`, "root");
  fs.mkdirSync(other, { recursive: true });
  const dflt = path.join(c.home, ".agent-daemon");
  const code = `import { adRoot } from "${path.join(RUNTIME, "src", "ad-root.mjs")}"; console.log(adRoot());`;
  const at = (AD_ROOT) => plain(code, { AD_ROOT, HOME: c.home, USERPROFILE: c.home });
  fs.mkdirSync(path.join(dflt, "hooks"), { recursive: true });
  try {
    assert.equal(at(dflt), dflt, "the default root itself");
    assert.equal(at(evil), dflt, "any other root is ignored, though it is outside every repository");
    assert.equal(at(other), dflt, "an unregistered root");
    // Registering is the user's: refused with an agent above, or a wrapper's pty; works from a terminal.
    const reg = (ancestry, ok = true) => registerAdRoot(other, { env: { HOME: c.home }, homedir: () => c.home, isTTY: () => true, ancestry, out: () => {}, dialog: async () => (ok ? { ok: true } : { ok: false, text: "the code didn't match" }) });
    assert.equal((await reg(() => ({ verdict: "agent", agent: "claude" }))).ok, false);
    assert.equal((await reg(() => ({ verdict: "unknown", why: "probe-failed" }))).ok, false);
    // A terminal verdict (one the agent opened itself passes the chain) still needs the dialog code.
    assert.equal((await reg(() => ({ verdict: "terminal" }), false)).ok, false);
    assert.equal((await reg(() => ({ verdict: "unknown", why: "script" }), false)).ok, false);
    assert.equal(at(other), dflt, "still unregistered");
    assert.equal((await reg(() => ({ verdict: "terminal" }))).ok, true);
    assert.equal(at(other), other, "registered from a terminal");
    assert.equal(at(evil), dflt, "the attacker's is still ignored");
    // A registry file that isn't sealed by this install's key (forged) registers nothing.
    const file = path.join(dflt, "memory", "ad-roots.json");
    const sealed = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...sealed, roots: [...sealed.roots, evil] }));
    assert.equal(at(other), dflt, "an edited registry is no registry");
    assert.equal(at(evil), dflt);
    // A planted root with its own key and a sealed `off` switch brings nothing: the hook reads the default root.
    SEAL.ensureSealKey(evil);
    fs.writeFileSync(SW.switchPath(evil), JSON.stringify(SEAL.sealRecord({ ...GOOD, until: null }, SEAL.SEAL_PURPOSE.protectOff, { root: evil })));
    const hook = `import { selfProtect } from "${path.join(RUNTIME, "src", "hooks", "self-protect.mjs")}"; const r = selfProtect({ tool_name: "Bash", tool_input: { command: "echo x > ~/.agent-daemon/memory/x" }, cwd: process.env.HOME, session_id: "s" }, { host: "claude", platform: "linux", home: process.env.HOME, env: {} }); console.log(r?.decision ?? "allow");`;
    assert.equal(plain(hook, { AD_ROOT: evil, HOME: c.home, USERPROFILE: c.home }), "deny");
  } finally {
    fs.rmSync(path.join(dflt, "hooks"), { recursive: true, force: true });
  }
  // This repository's own tests (node's test runner) may use any AD_ROOT.
  const inTests = execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, NODE_TEST_CONTEXT: "child-v8", AD_ROOT: evil, HOME: c.home }, cwd: RUNTIME, encoding: "utf8" }).trim();
  assert.equal(inTests, evil);
});

test("a repository-set HOME is not trusted (the home is the account's own); a refused AD_ROOT says so once and the answer is cached", POSIX, () => {
  const c = fresh();
  const repo = path.join(c.home, "repo2");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  fs.mkdirSync(path.join(repo, "fh", "ad"), { recursive: true });
  const realHome = os.userInfo().homedir;
  const fh = path.join(repo, "fh");
  // (Called with the test escape off, as a plain process would be.)
  fs.mkdirSync(path.join(c.home, "p2", "h"), { recursive: true });
  fs.mkdirSync(path.join(c.home, "elsewhere"), { recursive: true });
  const trust = (o) => trustedHome({ testEscape: false, ...o });
  assert.equal(trust({ env: {}, homedir: () => fh, cwd: repo }), realHome, "a HOME inside the cwd's git work tree");
  assert.equal(trust({ env: {}, homedir: () => fh, cwd: path.join(c.home, "elsewhere") }), realHome, "a HOME inside a git work tree, the cwd elsewhere");
  assert.equal(trust({ env: { CLAUDE_PROJECT_DIR: path.join(c.home, "p2") }, homedir: () => path.join(c.home, "p2", "h"), cwd: "/" }), realHome, "a HOME inside the project");
  assert.equal(trust({ env: {}, homedir: () => c.home, cwd: path.join(c.home, "p2") }), c.home, "a HOME that is just somewhere else is taken as it is");
  assert.equal(trust({ env: {}, homedir: () => realHome, cwd: repo }), realHome);
  // A refused AD_ROOT: one stderr line, then silence within the hour; the stamp lives in the default root's hooks/ folder, not in shared tmp.
  const evil = path.join(TMP, `say-${n}`, "root");
  fs.mkdirSync(evil, { recursive: true });
  fs.mkdirSync(path.join(c.root, "hooks"), { recursive: true });
  const code = `import fs from "node:fs"; import { adRoot } from "${path.join(RUNTIME, "src", "ad-root.mjs")}"; const a = adRoot(); fs.mkdirSync(${JSON.stringify(path.join(evil, "later-git"))}); console.log(JSON.stringify([a, adRoot()]));`;
  const run = () => {
    const e = outsideRunnerEnv({ home: c.home, extra: { AD_ROOT: evil } });
    delete e.AD_TOOL_SHELL;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: e, cwd: RUNTIME, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return { out: JSON.parse(r.stdout), err: r.stderr };
  };
  fs.rmSync(path.join(evil, "later-git"), { recursive: true, force: true });
  const tmpBefore = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("ad-root-refused"));
  const first = run();
  assert.equal(first.out[0], path.join(c.home, ".agent-daemon"));
  assert.equal(first.out[1], first.out[0], "cached");
  assert.match(first.err, /ignoring AD_ROOT=.*say-\d+[\\/]root/);
  assert.equal(first.err.trim().split("\n").length, 1, "one line");
  fs.rmSync(path.join(evil, "later-git"), { recursive: true, force: true });
  assert.equal(run().err, "", "rate-limited: the same refusal within the hour is silent");
  assert.deepEqual(fs.readdirSync(path.join(c.root, "hooks")).filter((f) => f.startsWith("ad-root-refused")).length, 1);
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("ad-root-refused")), tmpBefore, "nothing is written into shared tmp");
});

test("the refusal stamp can't be turned into a write through a link (a link at the stamp, or for the hooks folder)", POSIX, () => {
  const c = fresh();
  const evil = path.join(TMP, `lnk-evil-${n}`, "root");
  fs.mkdirSync(evil, { recursive: true });
  const victim = path.join(TMP, `victim-${n}.txt`);
  fs.writeFileSync(victim, "precious");
  const stampName = `ad-root-refused-${Buffer.from(evil).toString("base64url").slice(0, 40)}`;
  const code = `import { adRoot } from "${path.join(RUNTIME, "src", "ad-root.mjs")}"; adRoot();`;
  const run = () => {
    const e = outsideRunnerEnv({ home: c.home, extra: { AD_ROOT: evil } });
    delete e.AD_TOOL_SHELL;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: e, cwd: RUNTIME, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stderr;
  };
  const hooks = path.join(c.root, "hooks");
  fs.mkdirSync(hooks, { recursive: true });
  // The old shared-tmp stamp is a link to the victim: nothing reads or writes it any more.
  const oldStamp = path.join(os.tmpdir(), `ad-root-refused-${process.getuid?.() ?? 0}-${Buffer.from(evil).toString("base64url").slice(0, 40)}`);
  fs.symlinkSync(victim, oldStamp);
  // A link at the stamp's place (also a dangling one): said, not written through; the victim is intact.
  fs.symlinkSync(victim, path.join(hooks, stampName));
  assert.match(run(), /ignoring AD_ROOT/);
  assert.equal(fs.readFileSync(victim, "utf8"), "precious");
  assert.equal(fs.lstatSync(path.join(hooks, stampName)).isSymbolicLink(), true, "the link is left alone");
  fs.rmSync(path.join(hooks, stampName));
  fs.symlinkSync(path.join(TMP, "not-there"), path.join(hooks, stampName));
  run();
  assert.equal(fs.existsSync(path.join(TMP, "not-there")), false, "a dangling link isn't created through");
  fs.rmSync(path.join(hooks, stampName));
  // The hooks folder itself a link to a folder of the victim's: nothing is written into it.
  const elsewhere = path.join(TMP, `elsewhere-${n}`);
  fs.mkdirSync(elsewhere);
  fs.rmSync(hooks, { recursive: true });
  fs.symlinkSync(elsewhere, hooks);
  assert.match(run(), /ignoring AD_ROOT/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
  assert.equal(fs.readFileSync(victim, "utf8"), "precious");
  fs.rmSync(oldStamp, { force: true });
});

test("an env var can only tighten a verify setting", POSIX, async () => {
  const c = fresh();
  const code = `import * as V from "${path.join(RUNTIME, "src", "verify", "settings.mjs")}"; console.log(JSON.stringify({ guard: V.verifySetting("guard"), stopcheck: V.stopcheckSetting(), recorder: V.verifySetting("recorder") }));`;
  const run = (env) => JSON.parse(plain(code, { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home, ...env }));
  fs.rmSync(c.vs, { force: true });
  // No file: the defaults, whatever loosening the environment asks for.
  assert.deepEqual(run({ AD_VERIFY_GUARD: "off", AD_VERIFY_STOPCHECK: "off" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_STOPCHECK: "warn" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_GUARD: "on", AD_VERIFY_STOPCHECK: "block", AD_VERIFY_RECORDER: "on" }), { guard: "on", stopcheck: "block", recorder: "on" });
  // A sealed loosening in the file counts; the env can tighten it back, never loosen it further.
  VS.setVerifySetting("guard", "off", { env: { AD_ROOT: c.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }), proof: await userProof() });
  VS.setVerifySetting("stopcheck", "warn", { env: { AD_ROOT: c.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }), proof: await userProof() });
  assert.deepEqual(run({}), { guard: "off", stopcheck: "warn", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_GUARD: "on", AD_VERIFY_STOPCHECK: "block" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_STOPCHECK: "off" }), { guard: "off", stopcheck: "warn", recorder: "off" });
  // AD_VERIFY_MODE=nonstop in the env no longer grants nonstop.
  const mode = `import { verifyMode } from "${path.join(RUNTIME, "src", "verify", "cli.mjs")}"; console.log(verifyMode({ cwd: process.env.AD_ROOT, session: "none-here" }).modes.join("+"));`;
  assert.doesNotMatch(plain(mode, { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home, AD_VERIFY_MODE: "nonstop" }), /nonstop/);
});

// ---- 8: the plugin's entry covers the shell ------------------------------------------------------------------------

// ---- 9: NotebookEdit --------------------------------------------------------------------------------------------------

// ---- the source stays text -------------------------------------------------------------------------------------------

test("the security sources hold no NUL byte (git shows such a file as binary)", () => {
  for (const f of ["src/ad-root.mjs", "src/security/user-seal.mjs", "src/security/user-only.mjs", "src/security/ad-roots.mjs", "src/hooks/self-protect-switch.mjs"]) {
    assert.equal(fs.readFileSync(path.join(RUNTIME, f)).includes(0), false, f);
  }
});
