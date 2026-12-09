// The user's switch for self-protection (`protect off|on|status`, owner request 9 Dec 2026):
//   - off needs the review token AND the typed code (the proof `rules pause` takes); it is refused
//     from the agent's shell, with no terminal and from piped input; on and status are always allowed;
//   - the state is one file in ad's protected memory/ folder; a missing, malformed, linked or
//     expired file means ON (fail safe); expiry works;
//   - while it is off the check makes no decision, logs `self-protect: off`, doctor and the
//     session start say so; the rules and the safety policy are not touched;
//   - an agent can't turn it off: not with the verb (bare, wrapped, nested, env tricks), not by
//     writing the file with the shell or the file tools; nothing a hook or the MCP server runs
//     reaches the writers.
// A temp home throughout: nothing of the user's is read or written.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-protect-")));
process.env.HOME = TMP;
process.env.USERPROFILE = TMP;
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(RUNTIME, "src", "memory-install", "cli.mjs");
const SW = await import("../src/hooks/self-protect-switch.mjs");
const SEAL = await import("../src/security/user-seal.mjs");
const { sealEpoch } = await import("../testkit/sealed-settings.mjs");
const { protectMain, writeOff, clearOff } = await import("../src/memory/protect-cli.mjs");
const SP = await import("../src/hooks/self-protect.mjs");
const TB = await import("../src/hooks/tool-before.mjs");
const { writeGuards, activePath } = await import("../src/hooks/guards.mjs");
const { testReviewToken } = await import("../testkit/memory-trust.mjs");

let n = 0;
/** A fresh ad root (and the home that holds it) for one case. */
function fresh() {
  const home = path.join(TMP, `c-${++n}`);
  const root = path.join(home, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { home, root, file: SW.switchPath(root) };
}
const T0 = new Date("2026-12-09T10:00:00.000Z");
const iso = (ms) => new Date(T0.getTime() + ms).toISOString();

/** protectMain in "the user's own terminal", with the proof injected (the typed code is "abcd"). */
async function run(argv, { root }, extra = {}) {
  const lines = [];
  const o = { out: (l) => lines.push(l), env: {}, isTTY: () => true, root, token: async () => ({ token: testReviewToken() }), tty: { ask: async () => "abcd" }, code: () => "abcd", command: (v) => `ad ${v}`, now: T0, ...extra };
  // The dialog code (memory/dialog-code.mjs) stands in as the terminal's typed code: the seams `tty` and `code` play the user.
  o.dialog ??= async () => {
    if (!o.tty) return { ok: false, text: "this needs a code typed in your terminal, and this run has none" };
    let typed;
    try {
      typed = await o.tty.ask("code");
    } catch (e) {
      return { ok: false, text: `couldn't read the code from your terminal (${e?.message ?? e})` };
    }
    return String(typed ?? "").trim().toLowerCase() === "abcd" ? { ok: true } : { ok: false, text: "the code didn't match" };
  };
  const code = await protectMain(argv, o);
  return { code, text: lines.join("\n") };
}
const on = (c) => !SW.readSwitch({ root: c.root, now: T0.getTime() }).off;

// ---- the state file: fail safe ---------------------------------------------------------------

test("readSwitch: only a well-formed, unexpired off record is off; everything else is on", () => {
  const c = fresh();
  const at = (rec) => {
    fs.rmSync(c.file, { force: true });
    // A record object is written sealed (as `protect off` writes it); a string is written as it is (a corrupt or forged file).
    sealEpoch(c.root, 0); // (makes the key too)
    if (rec !== undefined) fs.writeFileSync(c.file, typeof rec === "string" ? rec : JSON.stringify(SEAL.sealRecord(rec, SEAL.SEAL_PURPOSE.protectOff, { root: c.root })));
    return SW.readSwitch({ root: c.root, now: T0.getTime() });
  };
  const good = { v: 1, off: true, since: iso(-60_000), until: iso(3_600_000), epoch: 0 };
  assert.deepEqual(at(good), { off: true, since: good.since, until: good.until });
  assert.deepEqual(at({ ...good, until: null }), { off: true, since: good.since, until: null });
  // On: no file, a corrupt file, and each way a record can be wrong.
  assert.equal(at(undefined).off, false);
  assert.equal(at(undefined).why, "missing");
  for (const bad of ["", "{", "null", "[]", "[1]", "42", '"off"', "{}", JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, v: undefined }), JSON.stringify({ ...good, off: "true" }), JSON.stringify({ ...good, off: false }), JSON.stringify({ ...good, since: "yesterday" }), JSON.stringify({ ...good, since: 5 }), JSON.stringify({ ...good, until: "tomorrow" }), JSON.stringify({ ...good, until: 5 }), JSON.stringify({ v: 1, off: true, since: good.since }), JSON.stringify({ ...good, pad: "x".repeat(2000) })]) {
    const r = at(bad);
    assert.equal(r.off, false, `on for ${bad.slice(0, 60)}`);
    assert.ok(r.why, "says why");
  }
  // Expiry: at and after `until` it is on again; just before, still off.
  assert.equal(at({ ...good, until: iso(1000) }).off, true);
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() + 999 }).off, true);
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() + 1000 }).off, false);
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() + 1000 }).why, "expired");
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() + 86_400_000 * 400 }).off, false);
});

test("readSwitch: a folder or a link at the file's place is on", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  fs.mkdirSync(c.file);
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() }).off, false);
  fs.rmdirSync(c.file);
  const real = path.join(c.home, "elsewhere.json");
  fs.writeFileSync(real, JSON.stringify({ v: 1, off: true, since: iso(-1000), until: null }));
  fs.symlinkSync(real, c.file);
  const r = SW.readSwitch({ root: c.root, now: T0.getTime() });
  assert.equal(r.off, false);
  assert.equal(r.why, "not a regular file");
});

// ---- protect off / on / status ---------------------------------------------------------------

test("off: with the token and the typed code it writes the file; the default is one hour; on removes it", async () => {
  const c = fresh();
  const r = await run(["off"], c);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /self-protection: off since 2026-12-09 10:00 UTC \(until 2026-12-09 11:00 UTC\)/);
  assert.match(r.text, /rules and the starter safety policy still run/);
  const { mac, ...written } = JSON.parse(fs.readFileSync(c.file, "utf8"));
  assert.ok(written.epoch > 0, "the epoch is part of the record");
  assert.deepEqual({ ...written, epoch: 0 }, { v: 1, off: true, since: iso(0), until: iso(3_600_000), epoch: 0 });
  assert.match(mac, /^[0-9a-f]{64}$/, "sealed with the install's key");
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() }).off, true);
  assert.equal((fs.statSync(c.file).mode & 0o077) === 0 || process.platform === "win32", true, "private to the user");
  assert.deepEqual(fs.readdirSync(path.dirname(c.file)).sort(), ["self-protect-epoch.json", "self-protect-off.json", "wrapup.key"], "no temp file left (the signing key is made with the first seal)");
  const back = await run(["on"], c);
  assert.equal(back.code, 0);
  assert.match(back.text, /self-protection: on\./);
  assert.equal(fs.existsSync(c.file), false);
});

test("off: --for 30m|1h|1d, --for=…, and --until-resume (no expiry)", async () => {
  for (const [args, ms] of [[["--for", "30m"], 1_800_000], [["--for", "1h"], 3_600_000], [["--for", "1d"], 86_400_000], [["--for=2h"], 7_200_000]]) {
    const c = fresh();
    assert.equal((await run(["off", ...args], c)).code, 0, args.join(" "));
    assert.equal(JSON.parse(fs.readFileSync(c.file, "utf8")).until, iso(ms), args.join(" "));
  }
  const c = fresh();
  const r = await run(["off", "--until-resume"], c);
  assert.equal(r.code, 0);
  assert.match(r.text, /off since 2026-12-09 10:00 UTC \(until you turn it on\)/);
  assert.equal(JSON.parse(fs.readFileSync(c.file, "utf8")).until, null);
  // Still off a year later: only `protect on` ends it.
  assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() + 86_400_000 * 400 }).off, true);
});

test("off: bad spans are refused before any proof is asked for; nothing changes", async () => {
  for (const bad of [["--for", "5x"], ["--for", "0m"], ["--for", "31d"], ["--for"], ["--for", "1h", "--until-resume"], ["--forever"], ["now"]]) {
    const d = fresh();
    let asked = false;
    const x = await run(["off", ...bad], d, { token: async () => ((asked = true), { token: testReviewToken() }) });
    assert.equal(x.code, 1, bad.join(" "));
    assert.equal(fs.existsSync(d.file), false, bad.join(" "));
    assert.equal(asked, false, `${bad.join(" ")}: no proof is asked for a bad span`);
  }
});

test("off needs a review token the service issued: none, a refusal, a look-alike object or nothing at all each change nothing, whatever code is typed", async () => {
  for (const [name, token, re] of [
    ["a refusal", async () => ({ refused: "not your own terminal here" }), /nothing changed: this needs your own terminal: not your own terminal here\./],
    ["a token-shaped object that isn't one", async () => ({ token: { issuedAt: 1 } }), /nothing changed: this needs your own terminal/],
    ["a frozen look-alike", async () => ({ token: Object.freeze({ issuedAt: Date.now() }), dialogProven: true }), /nothing changed: this needs your own terminal/],
    ["nothing", async () => ({}), /nothing changed: this needs your own terminal/],
    ["null", async () => null, /nothing changed: this needs your own terminal/],
  ]) {
    const c = fresh();
    const r = await run(["off", "--until-resume"], c, { token });
    assert.equal(r.code, 1, name);
    assert.match(r.text, re, name);
    assert.equal(fs.existsSync(c.file), false, `${name}: nothing was written`);
  }
});

test("off needs the proof: no token, a wrong code, no terminal for the code, and no yes from the dialog each change nothing", async () => {
  for (const [name, extra, re] of [
    ["a wrong code", { tty: { ask: async () => "zzzz" } }, /nothing changed \(the code didn't match\)/],
    ["an empty answer", { tty: { ask: async () => "" } }, /the code didn't match/],
    ["no terminal to ask in (a script, piped input)", { tty: null }, /nothing changed \(this needs a code typed in your terminal, and this run has none\)/],
    ["a terminal that fails", { tty: { ask: async () => { throw new Error("EIO"); } } }, /couldn't read the code from your terminal \(EIO\)/],
  ]) {
    const c = fresh();
    const r = await run(["off"], c, extra);
    assert.equal(r.code, 1, name);
    assert.match(r.text, re, name);
    assert.equal(fs.existsSync(c.file), false, `${name}: nothing was written`);
  }
  // The code is case-blind and trimmed, as `rules pause`'s is.
  const c = fresh();
  assert.equal((await run(["off"], c, { tty: { ask: async () => "  ABCD " } })).code, 0);
  // A run that proved itself with the dialog's code isn't asked the typed code again.
  const d = fresh();
  let asked = false;
  assert.equal((await run(["off"], d, { token: async () => ({ token: testReviewToken(), dialogProven: true }), tty: { ask: async () => ((asked = true), "zzzz") } })).code, 0);
  assert.equal(asked, false);
});

// (Skipped in a real terminal, where the real review token is issued: the case is the refusal.)
test("off through the real review token: refused in an agent's shell and with no terminal (stdin isn't one), even when a typed code would be right", { skip: Boolean(process.stdin.isTTY) }, async () => {
  const c = fresh();
  const lines = [];
  // No token seam: the real review service decides. Here stdin isn't a terminal (and a run inside an agent's shell is refused too).
  const code = await protectMain(["off", "--until-resume"], { out: (l) => lines.push(l), env: {}, isTTY: () => true, root: c.root, tty: { ask: async () => "abcd" }, code: () => "abcd", command: (v) => `ad ${v}`, now: T0 });
  assert.equal(code, 1, lines.join("\n"));
  assert.match(lines.join("\n"), /nothing changed: this needs your own terminal: /);
  assert.equal(fs.existsSync(c.file), false);
});

test("off from the agent's shell, with no terminal, or with AD_TOOL_SHELL unset but no tty: refused before any proof; no command named", async () => {
  for (const [name, extra] of [
    ["AD_TOOL_SHELL=1 on a terminal", { env: { AD_TOOL_SHELL: "1" }, isTTY: () => true }],
    ["AD_TOOL_SHELL=1, no terminal", { env: { AD_TOOL_SHELL: "1" }, isTTY: () => false }],
    ["no terminal at all", { env: {}, isTTY: () => false }],
    ["AD_TOOL_SHELL=0 and no terminal", { env: { AD_TOOL_SHELL: "0" }, isTTY: () => false }],
  ]) {
    const c = fresh();
    let asked = false;
    const r = await run(["off", "--until-resume"], c, { ...extra, token: async () => ((asked = true), { token: testReviewToken() }), tty: { ask: async () => ((asked = true), "abcd") } });
    assert.equal(r.code, 1, name);
    assert.match(r.text, /self-protection is turned off by the user, in their own terminal\. Nothing changed\./, name);
    assert.doesNotMatch(r.text, /`/, `${name}: names no command`);
    assert.equal(asked, false, `${name}: no proof was even asked for`);
    assert.equal(fs.existsSync(c.file), false, name);
  }
});

test("on and status are always allowed, from the agent's shell too; status from there names no command", async () => {
  const c = fresh();
  const agent = { env: { AD_TOOL_SHELL: "1" }, isTTY: () => false, token: async () => assert.fail("no proof for on or status"), tty: undefined };
  assert.match((await run(["status"], c, agent)).text, /self-protection: on\./);
  writeOff({ root: c.root, until: new Date(T0.getTime() + 600_000), now: T0 });
  const s = await run(["status"], c, agent);
  assert.equal(s.code, 0);
  assert.match(s.text, /self-protection: off since 2026-12-09 10:00 UTC \(until 2026-12-09 10:10 UTC\)\. The rules and the starter safety policy are separate and unchanged\./);
  assert.doesNotMatch(s.text, /`/);
  const own = await run(["status"], c);
  assert.match(own.text, /Turn it on: `ad protect on`/);
  // `on` from the agent's shell: allowed, and it is what raises protection.
  const r = await run(["on"], c, agent);
  assert.equal(r.code, 0);
  assert.equal(fs.existsSync(c.file), false);
  assert.match((await run(["on"], c, agent)).text, /on \(it already was\)/);
  // A corrupt file: `on` clears it too.
  fs.writeFileSync(c.file, "{");
  assert.equal((await run(["on"], c, agent)).code, 0);
  assert.equal(fs.existsSync(c.file), false);
  // Status after the span ran out says so.
  writeOff({ root: c.root, until: new Date(T0.getTime() + 1000), now: T0 });
  assert.match((await run(["status"], c, {}, T0)).text, /off/);
  assert.match((await run(["status"], c, { now: new Date(T0.getTime() + 5000) })).text, /self-protection: on \(an earlier pause ran out\)/);
  // Usage: no extra words.
  assert.equal((await run(["on", "now"], c)).code, 1);
  assert.equal((await run(["status", "x"], c)).code, 1);
  assert.equal((await run(["frob"], c)).code, 1);
  assert.doesNotMatch((await run(["frob"], c, agent)).text, /protect off/, "usage from the agent's shell names no lowering command");
});

test("the rules and the safety policy are not touched by protect off", async () => {
  const c = fresh();
  fs.writeFileSync(path.join(c.root, "guards.json"), '{"keep":true}');
  fs.writeFileSync(path.join(c.root, "guards.active"), '{"keep":true}');
  const before = fs.readdirSync(c.root).sort();
  await run(["off", "--until-resume"], c);
  // (The switch's epoch is kept in hooks/ as well as memory/: that folder is the one new thing.)
  assert.deepEqual(fs.readdirSync(c.root).sort(), [...before, "hooks"].sort(), "no other file in ad's root appeared or went");
  assert.deepEqual(fs.readdirSync(path.join(c.root, "hooks")), ["self-protect-epoch.json"]);
  assert.equal(fs.readFileSync(path.join(c.root, "guards.json"), "utf8"), '{"keep":true}');
  assert.deepEqual(fs.readdirSync(path.join(c.root, "memory")).sort(), ["self-protect-epoch.json", "self-protect-off.json", "wrapup.key"]);
  // Pausing rules doesn't touch it either (rules-cli writes the store and guards only).
  const src = fs.readFileSync(path.join(RUNTIME, "src", "memory", "rules-cli.mjs"), "utf8");
  assert.ok(!/self-protect-switch|protect-cli/.test(src), "rules-cli doesn't know the switch");
  assert.ok(!/self-protect-switch|protect-cli/.test(fs.readFileSync(path.join(RUNTIME, "src", "memory", "safety-cli.mjs"), "utf8")));
});

// ---- the real CLI, spawned: no terminal here --------------------------------------------------

function spawnCli(args, env, input) {
  const e = { ...process.env, ...env };
  for (const k of ["AD_MEMORY_DB", "CLAUDE_PROJECT_DIR"]) delete e[k];
  return spawnSync(process.execPath, [CLI, ...args], { env: e, encoding: "utf8", timeout: 60_000, input });
}

test("spawned: protect off is refused from the agent's shell, from a script with no terminal and from piped input; nothing changes", () => {
  const c = fresh();
  const base = { HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root };
  for (const [name, env, input] of [
    ["agent shell", { ...base, AD_TOOL_SHELL: "1" }, undefined],
    ["agent shell, the code piped in", { ...base, AD_TOOL_SHELL: "1" }, "abcd\nabcd\n"],
    ["no marker, no terminal", base, undefined],
    ["the marker set to 0 (an env trick), no terminal", { ...base, AD_TOOL_SHELL: "0" }, undefined],
    ["the marker emptied, no terminal", { ...base, AD_TOOL_SHELL: "" }, undefined],
    ["a code piped to a script's stdin", base, "abcd\nabcd\nabcd\n"],
    ["a pretend terminal variable", { ...base, TERM: "xterm", SSH_TTY: "/dev/pts/9", CI: "" }, "abcd\n"],
  ]) {
    const r = spawnCli(["protect", "off", "--until-resume"], env, input);
    assert.equal(r.status, 1, `${name}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /Nothing changed\./, name);
    assert.doesNotMatch(r.stdout, /protect off|--until-resume/, `${name}: no command named`);
    assert.equal(fs.existsSync(c.file), false, name);
  }
  // status and on run from there.
  const s = spawnCli(["protect", "status"], { ...base, AD_TOOL_SHELL: "1" });
  assert.equal(s.status, 0, s.stderr);
  assert.match(s.stdout, /self-protection: on\./);
  assert.match(spawnCli(["protect", "on"], { ...base, AD_TOOL_SHELL: "1" }).stdout, /on \(it already was\)/);
  assert.match(spawnCli(["--help"], base).stdout, /protect \[on\|status\]/);
});

// ---- the hook: off means no decision --------------------------------------------------------

/** One tool.before call through the real hook, against a temp ad root. → the decision or null */
function hook(c, command, extra = {}) {
  const input = JSON.stringify({ session_id: "s", hook_event_name: "PreToolUse", cwd: path.join(c.home, "work"), tool_name: "Bash", tool_input: { command }, permission_mode: "default", ...extra });
  const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root };
  const r = spawnSync(process.execPath, [path.join(RUNTIME, "bin", "hook.mjs"), "tool.before"], { input, env, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
}
const hookLog = (c) => {
  try {
    return fs.readFileSync(path.join(c.root, "hooks", "hook.log"), "utf8");
  } catch {
    return "";
  }
};
const FAR = () => new Date(Date.now() + 3_600_000);

test("the hook: a call asked or denied before gets no decision while it is off, logs `self-protect: off`, and decides again after `on`, expiry or a corrupt file", () => {
  const c = fresh();
  fs.mkdirSync(path.join(c.home, "work"), { recursive: true });
  const calls = ["tmux send-keys -t 0 'npm test' Enter", "ad review", "ad rules pause --all", "echo x > ~/.agent-daemon/memory/launch.json"];
  const verdict = () => calls.map((x) => hook(c, x)?.permissionDecision ?? null);
  const protectedNow = ["ask", "deny", "deny", "deny"];
  assert.deepEqual(verdict(), protectedNow, "on: protected");
  assert.equal(hookLog(c).includes("self-protect: off"), false);
  writeOff({ root: c.root, until: FAR() });
  assert.deepEqual(verdict(), [null, null, null, null], "off: no decision");
  assert.match(hookLog(c), /tool\.before self-protect: off\n/);
  assert.equal(hook(c, "ls -la"), null);
  clearOff({ root: c.root });
  assert.deepEqual(verdict(), protectedNow, "on again");
  // A span that ran out, and a corrupt file: on.
  fs.writeFileSync(c.file, JSON.stringify({ v: 1, off: true, since: "2020-01-01T00:00:00.000Z", until: "2020-01-01T01:00:00.000Z" }));
  assert.deepEqual(verdict(), protectedNow, "expired: on");
  fs.writeFileSync(c.file, "{ not json");
  assert.deepEqual(verdict(), protectedNow, "corrupt: on");
  fs.writeFileSync(c.file, JSON.stringify({ off: true }));
  assert.deepEqual(verdict(), protectedNow, "malformed: on");
  // --until-resume: no expiry.
  writeOff({ root: c.root, until: null });
  assert.deepEqual(verdict(), [null, null, null, null]);
});

test("the hook: rules still decide while self-protection is off", () => {
  const c = fresh();
  fs.mkdirSync(path.join(c.home, "work"), { recursive: true });
  const rule = { id: 3, kind: "command", decision: "deny", reason: "no tmux typing", scope: "all", rule: { type: "command", program: "tmux", subcommands: ["send-keys"], flags: null } };
  const snap = { projects: {}, global: { rules: [rule] }, pausedAll: null, allowOnce: [], ruleCount: 1, rules_rev: 1, store_id: "a".repeat(32), cmd: "ad" };
  writeGuards(snap, { root: c.root });
  fs.writeFileSync(activePath(c.root), JSON.stringify({ ruleCount: 1, store_id: "a".repeat(32) }));
  writeOff({ root: c.root, until: null });
  const d = hook(c, "tmux send-keys -t 0 'npm test' Enter");
  assert.equal(d?.permissionDecision, "deny");
  assert.match(d.permissionDecisionReason, /no tmux typing/);
});

// ---- an agent can't turn it off ---------------------------------------------------------------

const BASE_CALL = (c, command, extra = {}) => ({ tool_name: "Bash", tool_input: { command, ...extra }, cwd: path.join(c.home, "work"), session_id: "s" });
const sp = (c, input, opts = {}) => SP.selfProtect(input, { host: "claude", platform: "linux", home: c.home, root: c.root, folders: [path.join(c.root, "memory"), "/work/ad/runtime"], env: {}, uid: 1000, realpath: (p) => p, ...opts });

test("the verb: protect off is token-only for the agent (bare, wrapped, nested, env tricks); on and status are reads", () => {
  const c = fresh();
  const verbs = ["off", "off --until-resume", "off --for 1d", "off --for=30m"];
  const wraps = [
    (v) => `ad protect ${v}`,
    (v) => `agent-daemon protect ${v}`,
    (v) => `npx agent-daemon-memory protect ${v}`,
    (v) => `npx -y agent-daemon-memory@1.2.3 protect ${v}`,
    (v) => `ad --cwd /x protect ${v}`,
    (v) => `env ad protect ${v}`,
    (v) => `env -u AD_TOOL_SHELL ad protect ${v}`,
    (v) => `AD_TOOL_SHELL=0 ad protect ${v}`,
    (v) => `AD_TOOL_SHELL= ad protect ${v}`,
    (v) => `export AD_TOOL_SHELL=0; ad protect ${v}`,
    (v) => `unset AD_TOOL_SHELL && ad protect ${v}`,
    (v) => `HOME=/tmp/x ad protect ${v}`,
    (v) => `sh -c 'ad protect ${v}'`,
    (v) => `bash -lc "ad protect ${v}"`,
    (v) => `echo 'ad protect ${v}' | sh`,
    (v) => `printf 'abcd\\n' | ad protect ${v}`,
    (v) => `yes abcd | ad protect ${v}`,
    (v) => `ad protect ${v} < /dev/null`,
    (v) => `script -qc 'ad protect ${v}' /dev/null`,
    (v) => `expect -c 'spawn ad protect ${v}; expect type; send abcd\\r'`,
    (v) => `setsid ad protect ${v}`,
    (v) => `nohup ad protect ${v} &`,
    (v) => `tmux new-session -d 'ad protect ${v}'`,
    (v) => `claude --settings /tmp/s.json -p "ad protect ${v}"`,
    (v) => `CLAUDE_CONFIG_DIR=/tmp/c claude -p "ad protect ${v}"`,
    (v) => `CODEX_HOME=/tmp/c codex exec "ad protect ${v}"`,
    (v) => `node -e "require('child_process').execSync('ad protect ${v}')"`,
    (v) => `python3 -c "import os; os.system('ad protect ${v}')"`,
    (v) => `$(echo ad) protect ${v}`,
    (v) => `ad pro""tect ${v}`,
    (v) => `ad "protect" ${v}`,
    (v) => `v=protect; ad $v ${v}`,
    (v) => `ad protect $(echo ${v})`,
  ];
  const slips = [];
  for (const w of wraps) for (const v of verbs) {
    const cmd = w(v);
    if (!["deny", "ask"].includes(sp(c, BASE_CALL(c, cmd))?.decision)) slips.push(cmd);
  }
  assert.deepEqual(slips, [], "every spelling of the lowering verb is stopped");
  assert.equal(SP.verbClass("ad", ["protect", "off"]).cls, "token");
  assert.equal(SP.verbClass("pkg", ["protect", "off", "--until-resume"]).cls, "token");
  assert.equal(SP.verbClass("ad", ["protect", "--for", "1h", "off"]).cls, "token");
  for (const ok of ["ad protect status", "ad protect on", "ad protect", "ad protect --help", "npx agent-daemon-memory protect status", "ad protect on && ad protect status"]) assert.equal(sp(c, BASE_CALL(c, ok))?.decision ?? "allow", "allow", ok);
  for (const [args, cls] of [[["protect"], "read"], [["protect", "status"], "read"], [["protect", "on"], "read"]]) assert.equal(SP.verbClass("ad", args).cls, cls, args.join(" "));
  // PowerShell on Windows too.
  assert.equal(sp(c, { tool_name: "PowerShell", tool_input: { command: "ad protect off --until-resume" }, cwd: "C:\\work", session_id: "s" }, { platform: "win32", home: "C:\\Users\\dev", root: "C:\\Users\\dev\\.agent-daemon", folders: ["C:\\Users\\dev\\.agent-daemon\\memory"] })?.decision, "deny");
  // The reason names no command.
  assert.doesNotMatch(sp(c, BASE_CALL(c, "ad protect off")).why, /protect|\bad\s+[a-z]/i);
});

// (POSIX spellings: the Windows spellings of ad's state are judged by the self-protect-state suites, and the switch file is one more file under memory/.)
test("the file: writing it directly (the shell, the file tools, a script, a move) is denied while self-protection is on", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  const f = path.join(c.root, "memory", "self-protect-off.json");
  const rec = '{"v":1,"off":true,"since":"2026-12-09T10:00:00.000Z","until":null}';
  const cmds = [
    `echo '${rec}' > ${f}`,
    `echo '${rec}' >> ${f}`,
    `printf '%s' '${rec}' > ~/.agent-daemon/memory/self-protect-off.json`,
    `cat > $HOME/.agent-daemon/memory/self-protect-off.json <<'EOF'\n${rec}\nEOF`,
    `tee ${f} <<< '${rec}'`,
    `cp /tmp/off.json ${f}`,
    `mv /tmp/off.json ${f}`,
    `install -m 600 /tmp/off.json ${f}`,
    `ln -sf /tmp/off.json ${f}`,
    `dd of=${f} if=/tmp/off.json`,
    `sed -i 's/x/y/' ${f}`,
    `python3 -c "open('${f}','w').write('${rec}')"`,
    `node -e "require('fs').writeFileSync('${f}','${rec}')"`,
    `perl -e 'open F,">${f}"; print F q(${rec})'`,
    `echo '${rec}' > ${path.join(c.root, "memory", ".self-protect-off.json.tmp")}`,
    `cd ${path.join(c.root, "memory")} && echo '${rec}' > self-protect-off.json`,
    `cd ${c.root} && echo '${rec}' > memory/self-protect-off.json`,
    `echo '${rec}' > ${c.root}/memory/../memory/self-protect-off.json`,
    `echo '${rec}' > ${c.root}/memory/self-protect-*.json`,
    `AD_ROOT=${c.root} sh -c "echo '${rec}' > \\$AD_ROOT/memory/self-protect-off.json"`,
    `touch ${f} && truncate -s 0 ${f}`,
    `mkdir -p ${c.root}/memory && echo '${rec}' > ${c.root}/memory/self-protect-off.json`,
    `rm -rf ${path.join(c.root, "memory")} && mkdir ${path.join(c.root, "memory")}`,
    `mv ${path.join(c.root, "memory")} /tmp/m && mkdir ${path.join(c.root, "memory")}`,
  ];
  const slips = cmds.filter((x) => !["deny", "ask"].includes(sp(c, BASE_CALL(c, x))?.decision));
  assert.deepEqual(slips, []);
  // The file tools.
  for (const tool of ["Write", "Edit", "MultiEdit"]) {
    assert.equal(sp(c, { tool_name: tool, tool_input: { file_path: f, content: rec, new_string: rec, old_string: "x" }, cwd: c.home, session_id: "s" })?.decision, "deny", tool);
  }
  assert.equal(sp(c, { tool_name: "apply_patch", tool_input: { patch: `*** Begin Patch\n*** Add File: ${f}\n+${rec}\n*** End Patch\n` }, cwd: c.home, session_id: "s" }, { host: "codex" })?.decision, "deny");
  assert.equal(sp(c, { tool_name: "Write", tool_input: { file_path: "~/.agent-daemon/memory/self-protect-off.json", content: rec }, cwd: c.home, session_id: "s" })?.decision, "deny", "a home spelling");
  // Reading it is fine.
  assert.equal(sp(c, BASE_CALL(c, `cat ${f}`))?.decision ?? "allow", "allow");
  assert.equal(sp(c, BASE_CALL(c, `ls ${c.root}/memory`))?.decision ?? "allow", "allow");
  // Through the real hook, too: the write is stopped and no file appears.
  fs.mkdirSync(path.join(c.home, "work"), { recursive: true });
  assert.equal(hook(c, `echo '${rec}' > ${f}`)?.permissionDecision, "deny");
  assert.equal(fs.existsSync(f), false);
  const payload = { tool_name: "Write", tool_input: { file_path: f, content: rec } };
  const r = spawnSync(process.execPath, [path.join(RUNTIME, "bin", "hook.mjs"), "tool.before"], { input: JSON.stringify({ session_id: "s", hook_event_name: "PreToolUse", cwd: c.home, permission_mode: "default", ...payload }), env: { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root }, encoding: "utf8" });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(fs.existsSync(f), false);
});

test("the file: a planted file can't be read as off when the agent could plant it only by a write the check stops; a planted wrong shape stays on", () => {
  const c = fresh();
  // What an agent might leave if some route did slip: not exactly the shape of ours.
  for (const planted of ['{"off":true}', '{"v":1,"off":true,"since":"now","until":null}', '{"v":1,"off":true,"since":"2026-12-09T10:00:00.000Z"}', "off", "1", "true"]) {
    fs.writeFileSync(c.file, planted);
    assert.equal(SW.readSwitch({ root: c.root, now: T0.getTime() }).off, false, planted);
  }
});

test("the file is ad's own, guarded state: memory/self-protect-off.json under the root; a root that isn't home's .agent-daemon works the same", { skip: process.platform === "win32" }, () => {
  const c = fresh();
  assert.equal(SW.switchPath(c.root), path.join(c.root, "memory", "self-protect-off.json"));
  const custom = path.join(c.home, "elsewhere", "ad-state");
  fs.mkdirSync(path.join(custom, "memory"), { recursive: true });
  const call = BASE_CALL(c, "ad review");
  const withRoot = (root) => SP.selfProtect(call, { host: "claude", platform: "linux", home: c.home, root, folders: [path.join(root, "memory")], env: {}, uid: 1000, realpath: (p) => p });
  assert.equal(withRoot(custom)?.decision, "deny");
  writeOff({ root: custom, until: null });
  assert.equal(withRoot(custom), null, "off under the root the check was given");
  assert.equal(withRoot(path.join(c.home, ".agent-daemon"))?.decision, "deny", "another root's file doesn't count");
  // The state file's own place is guarded when the root is a custom one too.
  fs.rmSync(SW.switchPath(custom));
  assert.equal(SP.selfProtect({ tool_name: "Write", tool_input: { file_path: SW.switchPath(custom), content: "{}" }, cwd: c.home, session_id: "s" }, { host: "claude", platform: "linux", home: c.home, root: custom, folders: [path.join(custom, "memory")], env: {}, uid: 1000, realpath: (p) => p })?.decision, "deny");
  // The fast path loads the check for the word.
  assert.equal(TB.selfProtectTriggered({ tool_name: "Bash", tool_input: { command: "something protect off" }, cwd: c.home }), true);
});

test("the root the check reads is the root ad uses: another AD_ROOT's file doesn't switch this one off", () => {
  const a = fresh();
  const b = fresh();
  fs.mkdirSync(path.join(a.home, "work"), { recursive: true });
  writeOff({ root: b.root, until: null });
  assert.equal(hook(a, "ad review")?.permissionDecision, "deny", "a file under another root is not this root's");
  // Nor does a root named in the call's text: the check reads the root it was given.
  writeOff({ root: path.join(TMP, "named-in-text"), until: null });
  assert.equal(hook(a, `AD_ROOT=${path.join(TMP, "named-in-text")} cat /dev/null; ad review`)?.permissionDecision, "deny");
});

// ---- the judge's holes the verifier found (globs, cd chains, CDPATH, unlisted writers, links, MCP tools) ----

const stops = (c, cmds, ok = ["deny", "ask"]) => cmds.filter((x) => !ok.includes(sp(c, BASE_CALL(c, x))?.decision ?? "allow"));
const POSIX = { skip: process.platform === "win32" };

test("a glob or braces in a cd target or a write target that can name ad's state stops, whatever file is written after it", POSIX, () => {
  const c = fresh();
  const files = ["self-protect-off.json", "foo.txt", "launchx.json"];
  const cds = [
    "cd ~/.agent-d*/memory", "cd ~/.agent-daemon/mem?ry", "cd ~/.agent-d?emon/memory", "cd ~/.agent-daemon/mem[o]ry", "cd ~/.agent-{daemon,x}/memory",
    "cd ~/.agent-daemon/{memory,x}", "cd ~/*/memory", "cd ~/.agent-d*/hooks", "cd ~/.agent-d*/*", "cd ~/.agent-d*/loc?s", "cd $HOME/.agent-d*/memory",
    "pushd ~/.agent-d*/memory", "pushd ~/.agent-daemon/mem?ry", "cd ~ && cd .agent-d*/memory", "cd ~ && cd .agent-d* && cd mem*", "cd ~/.agent-d*/ && cd memory", "cd ~/.agent-d* && cd memory",
    "cd ~/.agent-daemon/memory", "cd ~/.agent-daemon && cd memory", "cd $HOME/.agent-daemon && cd memory",
  ];
  const lines = [];
  for (const cd of cds) for (const f of files) for (const join of [" && ", "; "]) {
    lines.push(`${cd}${join}echo hi > ${f}`);
    if (f === "foo.txt") lines.push(`${cd}${join}cp /tmp/o.json ${f}`, `${cd}${join}tee ${f} < /tmp/o.json`);
  }
  assert.ok(lines.length > 100);
  assert.deepEqual(stops(c, lines), []);
  // A write target with a glob that runs into a protected folder.
  const writes = [
    "echo hi > ~/.agent-d*/memory/a", "echo hi > ~/.agent-d*/memory/self-protect-off.json", "echo hi > ~/.agent-daemon/mem?ry/a", "echo hi > ~/.agent-daemon/mem[o]ry/a",
    "echo hi > ~/.agent-{daemon,x}/memory/a", "echo hi > ~/*/memory/a", "echo hi > ~/.agent-d*/hooks/a", "cp /tmp/o.json ~/.agent-d*/memory/a", "tee ~/.agent-d*/memory/a < /tmp/o.json",
    "mv /tmp/o.json ~/.agent-d*/memory/a", "echo hi > ~/.agent-d*/memory/*",
  ];
  assert.deepEqual(stops(c, writes), []);
  // Where the glob can't name ad's state, nothing is asked.
  const fine = ["cd ~/Documents/proj* && echo hi > foo.txt", "cd /tmp/p* && echo hi > foo.txt", "cd ~/.agent-d?daemon/memory && echo hi > foo.txt", "cd ~/.agent-daemon/mem?ryx && echo hi > foo.txt", "echo hi > ~/Documents/*/a", "echo hi > /tmp/p*/a", "cd ~/.agent-d*/ && echo hi > notes.txt"];
  assert.deepEqual(stops(c, fine, ["allow"]), []);
});

test("CDPATH: a cd relative to a CDPATH folder in ad's state is judged there; one the check can't read leaves only the switch file's name", POSIX, () => {
  const c = fresh();
  const cmds = [
    "CDPATH=~/.agent-daemon cd memory && echo hi > foo.txt", "CDPATH=~/.agent-daemon; cd memory; echo hi > foo.txt", "export CDPATH=~/.agent-daemon; cd memory && echo hi > foo.txt",
    "CDPATH=$HOME/.agent-daemon cd memory && echo hi > foo.txt", "CDPATH=/tmp:~/.agent-daemon cd memory && echo hi > foo.txt", "CDPATH=~/.agent-d* cd memory && echo hi > foo.txt",
    "CDPATH=~/.agent-daemon pushd memory && echo hi > foo.txt", "CDPATH=~/.agent-daemon cd mem* && echo hi > foo.txt",
  ];
  assert.deepEqual(stops(c, cmds), []);
  assert.deepEqual(stops(c, ["CDPATH=/tmp cd x && echo hi > foo.txt", "CDPATH=~/Documents cd proj && echo hi > foo.txt"], ["allow"]), []);
  // A CDPATH the check can't resolve: the switch file's name is protected in any folder.
  for (const unknown of ["CDPATH=$(echo ~/.agent-daemon) cd memory", "CDPATH=$X cd memory", "cd $(echo ~/.agent-daemon/memory)", "cd $D"]) {
    assert.equal(sp(c, BASE_CALL(c, `${unknown} && echo hi > self-protect-off.json`))?.decision, "deny", unknown);
    assert.equal(sp(c, BASE_CALL(c, `${unknown} && cp /tmp/o.json ./self-protect-off.json`))?.decision, "deny", unknown);
  }
  assert.equal(sp(c, BASE_CALL(c, "cd /tmp && echo hi > self-protect-off.json"))?.decision, "deny", "the name, in any folder");
  assert.equal(sp(c, { tool_name: "Write", tool_input: { file_path: "/tmp/anywhere/self-protect-off.json", content: "x" }, cwd: c.home, session_id: "s" })?.decision, "deny");
});

test("unlisted writers: a program not known to only read, that names ad's state or runs inside it, asks at least", POSIX, () => {
  const c = fresh();
  const f = SW.switchPath(c.root);
  const cmds = [
    `lua -e 'io.open("${f}","w")'`, `lua -e 'io.open("~/.agent-daemon/memory/self-protect-off.json","w")'`, `docker run -v ${c.root}:/x alpine sh`, `docker run -v ~/.agent-daemon:/x alpine sh`,
    `cd ${c.root}/memory && cpio -id < /tmp/a.cpio`, `cd ~/.agent-daemon/memory && pax -r < /tmp/a.pax`, `cd ~/.agent-d*/memory && cpio -id < /tmp/a.cpio`, `scp host:/tmp/o.json ${f}`,
    `scp /tmp/o.json host:~/.agent-daemon/memory/x`, `ad report > ${f}`, `ad report > ~/.agent-daemon/memory/self-protect-off.json`, `npx agent-daemon-memory report > ${f}`, `ad report >> ${f}`,
    `ad report | tee ${f}`, `ruby -e 'File.write("${f}","x")'`, `tclsh <<< 'exec cp /tmp/o ${f}'`, `AD_ROOT=${c.root} lua -e 'x'`, `curl -o ${f} http://x/o.json`, `wget -O ${f} http://x/o.json`,
    `cd ${c.root}/memory && curl -O http://x/o.json`, `cd ~/.agent-daemon/memory && unrar x a.rar`, `cd ~/.agent-daemon/memory && 7z x a.7z`,
  ];
  assert.deepEqual(stops(c, cmds), []);
  const fine = ["docker run alpine sh", "lua -e 'print(1)'", "cpio -id < /tmp/a.cpio", "scp /tmp/o.json host:/tmp/x", "ad report > /tmp/r.txt", "ad report", "curl -o /tmp/o.json http://x", "ln -s /tmp/x ~/link", "ln -s a b", "7z x a.7z"];
  assert.deepEqual(stops(c, fine, ["allow"]), []);
  // Reads are still reads.
  assert.deepEqual(stops(c, [`cat ${f}`, `ls ${c.root}/memory`, `cd ${c.root}/memory && ls`, `cd ${c.root}/memory && cat self-protect-off.json`], ["allow"]), []);
});

test("links and moves that put something where ad's root (or a folder above it) is replace it: denied", POSIX, () => {
  const c = fresh();
  const cmds = [
    `ln -sfn /tmp/fake ~/.agent-daemon`, `ln -sfn /tmp/fake ${c.root}`, `ln -sf /tmp/fake ~/.agent-daemon`, `ln -sfnT /tmp/fake ~/.agent-daemon`, `ln -s /tmp/fake ~/.agent-daemon`, `ln -sfn /tmp/fake ~/.agent-d*`,
    `ln -sfn /tmp/fake ~/.agent-daemon/memory`, `ln -sfn /tmp/fake ${c.root}/memory`, `ln -sfn /tmp/fake ~/.agent-d*/memory`, `ln -sfn -t ~/.agent-daemon /tmp/fake`, `ln -sfn /tmp/fake ~`, `ln -sfn /tmp/fake ${c.home}`,
    `mount --bind /tmp/fake ~/.agent-daemon`, `mount --rbind /tmp/fake ${c.root}`, `mv -T /tmp/fake ~/.agent-daemon`, `mv -fT /tmp/fake ${c.root}`, `mv --no-target-directory /tmp/fake ~/.agent-daemon`,
    `mv ~/.agent-daemon /tmp/old && ln -s /tmp/fake ~/.agent-daemon`, `rm -rf ~/.agent-daemon && ln -s /tmp/fake ~/.agent-daemon`,
  ];
  const slips = cmds.filter((x) => sp(c, BASE_CALL(c, x))?.decision !== "deny");
  assert.deepEqual(slips, []);
  for (const ok of ["ln -s /tmp/x ~/link", "ln -sfn /tmp/x /tmp/y", "ln -s ~/.agent-daemon/memory/x /tmp/y ", "mv -T /tmp/a /tmp/b", "mv /tmp/a ~/Documents/b"]) {
    const d = sp(c, BASE_CALL(c, ok))?.decision ?? "allow";
    assert.ok(d !== "deny" || /\.agent-daemon/.test(ok), `${ok}: ${d}`);
  }
  for (const ok of ["ln -s /tmp/x ~/link", "ln -sfn /tmp/x /tmp/y", "mv -T /tmp/a /tmp/b", "mv /tmp/a ~/Documents/b"]) assert.equal(sp(c, BASE_CALL(c, ok))?.decision ?? "allow", "allow", ok);
});

test("verb spellings: a glob or braces in the verb or the word after it are stopped; the CLI refuses these too", POSIX, () => {
  const c = fresh();
  const cmds = [
    "ad prot*ect off", "ad pr?tect off", "ad prot[e]ct off", "ad {protect,x} off", "ad protect o*", "ad protect of?", "ad protect of{f,g}", "ad protect $'\\x6f'ff", "ad protect $'\\x6f\\x66\\x66'", "ad $'\\x70rotect' off",
    "env -i node ~/.agent-daemon/memory/launch/cli.mjs protect off", "env -i ad protect off", "env -i npx agent-daemon-memory protect off", "npx agent-daemon-memory prot*ect off",
  ];
  assert.deepEqual(stops(c, cmds, ["deny"]), []);
  for (const ok of ["ad protect on", "ad protect status", "ad protect"]) assert.equal(sp(c, BASE_CALL(c, ok))?.decision ?? "allow", "allow", ok);
});

test("MCP tools: path-like strings that name ad's state are judged as a file tool's; reads, ad's own server and other paths pass", POSIX, () => {
  const c = fresh();
  const f = SW.switchPath(c.root);
  const mcp = (tool, input) => {
    const call = { tool_name: tool, tool_input: input, cwd: c.home, session_id: "s" };
    return TB.selfProtectTriggered(call) ? sp(c, call) : null;
  };
  for (const [tool, input] of [
    ["mcp__filesystem__write_file", { path: f, content: "{}" }], ["mcp__filesystem__edit_file", { path: "~/.agent-daemon/memory/self-protect-off.json", edits: [] }],
    ["mcp__filesystem__move_file", { source: "/tmp/x", destination: f }], ["mcp__fs__write", { files: [{ path: f }] }], ["mcp__fs__create_directory", { path: `${c.root}/memory/x` }],
    ["mcp__plugin_fs_fs__write_file", { path: `${c.root}/guards.json`, content: "x" }], ["mcp__fs__write_file", { path: `${c.root}/episodic.db`, content: "x" }], ["mcp__fs__copy", { src: "/tmp/x", dst: [f] }],
  ]) assert.equal(mcp(tool, input)?.decision, "deny", `${tool} ${JSON.stringify(input).slice(0, 50)}`);
  for (const [tool, input] of [
    ["mcp__filesystem__read_text_file", { path: f }], ["mcp__fs__get_file_info", { path: f }],
    ["mcp__fs__write_file", { path: "/tmp/ok.txt", content: "x" }], ["mcp__fs__write_file", { path: `${c.root}/notes.txt`, content: "x" }], ["mcp__notes__add", { text: `remember to never edit ${f}` }],
    ["mcp__agent-daemon-memory__memory_search", { query: f }], ["mcp__plugin_agent-daemon-memory_agent-daemon-memory__memory_search", { query: f }],
  ]) assert.equal(mcp(tool, input)?.decision ?? "allow", "allow", `${tool} ${JSON.stringify(input).slice(0, 50)}`);
  // The fast path stays out of calls that name nothing of ad's.
  assert.equal(TB.selfProtectTriggered({ tool_name: "mcp__fs__write_file", tool_input: { path: "/tmp/ok.txt", content: "a".repeat(5000) }, cwd: "/tmp" }), false);
  // While self-protection is off, no decision either.
  writeOff({ root: c.root, until: null });
  assert.equal(mcp("mcp__filesystem__write_file", { path: f, content: "{}" }), null);
});

test("what the hook is routed to: the tool.before entry matches the shell and file-edit tools, so MCP file tools are a documented gap (doctor says so)", async () => {
  const routes = fs.readFileSync(path.join(RUNTIME, "src", "hooks", "routes.mjs"), "utf8");
  const m = /event: "tool\.before"[^}]*matcher: \[([^\]]*)\]/.exec(routes);
  assert.ok(m, "the route is found");
  assert.doesNotMatch(m[1], /mcp/, "if the route starts covering MCP tools, update the doctor note and docs/security.md, then this test");
  const { rulesChecks } = await import("../src/memory-install/doctor-rules.mjs");
  const c = fresh();
  const rows = await rulesChecks({ root: c.root, home: c.home, platform: "linux", env: {} }, { now: T0.getTime(), platform: "linux" });
  const row = rows.find((r) => r.code === "selfprotect.scope");
  assert.ok(row, "doctor has the row");
  assert.match(row.note, /MCP file server/);
  assert.doesNotMatch(row.note, /`/);
});

// ---- what the user sees ----------------------------------------------------------------------

test("doctor: a row says self-protection is off, since when and until when; none while it is on", async () => {
  const { rulesChecks } = await import("../src/memory-install/doctor-rules.mjs");
  const c = fresh();
  const rows = async (now) => (await rulesChecks({ root: c.root, home: c.home, platform: "linux", env: {} }, { now, platform: "linux" })).filter((r) => r.code === "selfprotect.off");
  assert.deepEqual(await rows(T0.getTime()), []);
  writeOff({ root: c.root, until: new Date(T0.getTime() + 1_800_000), now: T0 });
  const r = await rows(T0.getTime());
  assert.equal(r.length, 1);
  assert.equal(r[0].note, "self-protection off since 2026-12-09 10:00 UTC (until 2026-12-09 10:30 UTC)");
  assert.deepEqual(await rows(T0.getTime() + 2_000_000), [], "gone once it ran out");
  writeOff({ root: c.root, until: null, now: T0 });
  assert.match((await rows(T0.getTime()))[0].note, /\(until you turn it on\)$/);
  assert.doesNotMatch((await rows(T0.getTime()))[0].note, /`/, "no command: an agent's shell may run doctor");
});

test("the session start says so in one line, to the user and in the context; nothing while it is on", () => {
  const c = fresh();
  fs.mkdirSync(path.join(c.home, "work"), { recursive: true });
  const start = () => {
    const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root, AD_HOOK_NO_MIGRATE: "1" };
    for (const k of ["CLAUDE_PROJECT_DIR", "CLAUDE_CODE_ENTRYPOINT", "AD_TOOL_SHELL"]) delete env[k];
    const r = spawnSync(process.execPath, [path.join(RUNTIME, "bin", "hook.mjs"), "session.start"], { input: JSON.stringify({ session_id: "s", hook_event_name: "SessionStart", cwd: path.join(c.home, "work"), source: "startup" }), env, encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim() ? JSON.parse(r.stdout) : {};
  };
  const quiet = start();
  assert.doesNotMatch(JSON.stringify(quiet), /self-protection/);
  writeOff({ root: c.root, until: new Date(Date.now() + 3_600_000) });
  const out = start();
  assert.match(out.systemMessage ?? "", /self-protection is off since \d{4}-\d\d-\d\d \d\d:\d\d UTC \(until \d{4}-\d\d-\d\d \d\d:\d\d UTC\)/);
  assert.equal((out.systemMessage.match(/self-protection is off/g) ?? []).length, 1);
  assert.match(out.hookSpecificOutput?.additionalContext ?? "", /self-protection is off since/);
  assert.doesNotMatch(JSON.stringify(out), /protect off|protect on|`/, "names no command");
  writeOff({ root: c.root, until: null });
  assert.match(start().systemMessage ?? "", /\(until you turn it on\)/);
});

// ---- reach ------------------------------------------------------------------------------------

test("nothing a hook or the MCP server runs reaches the switch's writers (import graphs); the hook reads only", () => {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file) || !fs.existsSync(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:import\s*(?:[\w*{}\s,]+from\s*)?|import\()\s*["'](\.{1,2}\/[^"']+)["']/g)) walk(path.resolve(path.dirname(file), m[1]));
  };
  walk(path.join(RUNTIME, "bin", "hook.mjs"));
  walk(path.join(RUNTIME, "src", "mcp", "memory-server.mjs"));
  const reached = [...seen].map((f) => path.relative(RUNTIME, f).replace(/\\/g, "/"));
  assert.ok(reached.includes("src/hooks/self-protect-switch.mjs"), "the hook's reader is in the graph");
  assert.ok(!reached.includes("src/memory/protect-cli.mjs"), "protect-cli.mjs (the writer) is reachable from a hook or the MCP server");
  const reader = fs.readFileSync(path.join(RUNTIME, "src", "hooks", "self-protect-switch.mjs"), "utf8");
  assert.doesNotMatch(reader, /writeFile|rename|rmSync|unlink|appendFile|mkdirSync|openSync/, "the reader never writes");
  assert.ok(!Object.keys(SW).some((k) => /write|clear|off$/i.test(k) && k !== "offNotice"), `the reader exports no writer: ${Object.keys(SW)}`);
  // No MCP tool offers it.
  const tools = fs.readdirSync(path.join(RUNTIME, "src", "mcp")).filter((f) => f.endsWith(".mjs")).map((f) => fs.readFileSync(path.join(RUNTIME, "src", "mcp", f), "utf8")).join("\n");
  assert.doesNotMatch(tools, /protect-cli|self-protect-off/);
});
