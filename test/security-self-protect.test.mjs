// The self-protect security findings of the 9 Dec 2026 audit, one regression test each:
//   1 the user's switches (protect off, verify settings) are sealed with the install's secret
//   2 PROT_DIRS names verify, flows, engine and projects (a cd glob into them)
//   3 cd history (`cd -`, popd, pushd) makes the folder unknown: bare-name rules apply
//   4 inline code that writes and builds its path at run time asks, or denies when aimed at ad's state
//   5 a command over 64 KB (an incomplete parse) is denied on a protected name or a write operator
//   6 `verify config <loosening>` is a protected verb; the shared user-only gate looks above the process
//   7 AD_ROOT inside a repository is ignored; an env var can only tighten a verify setting
//   8 the plugin's PreToolUse entry covers the shell (self-protection for a plugin-only install)
//   9 NotebookEdit's notebook_path is judged like a file tool's path

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-secsp-")));
for (const k of ["AD_ROOT", "AD_MEMORY_DB", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "AD_VERIFY_GUARD", "AD_VERIFY_STOPCHECK", "AD_VERIFY_MODE"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SW = await import("../src/hooks/self-protect-switch.mjs");
const { protectMain, writeOff } = await import("../src/memory/protect-cli.mjs");
const SEAL = await import("../src/security/user-seal.mjs");
const { registerAdRoot } = await import("../src/security/ad-roots.mjs");
const GATE = await import("../src/security/user-only.mjs");
const VS = await import("../src/verify/settings.mjs");
const { selfProtect } = await import("../src/hooks/self-protect.mjs");
const { selfProtectTriggered } = await import("../src/hooks/tool-before.mjs");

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
  return { home, root, proj, sw: SW.switchPath(root), vs: path.join(root, "verify", "settings.json") };
}

/** The check, as the hook runs it: the fast path first (a call it doesn't trigger on is allowed), then self-protection. */
function decide(c, payload, extra = {}, { direct = false } = {}) {
  const p = { session_id: "s", cwd: c.proj, ...payload };
  if (!direct && !/^(?:write|edit|multiedit|notebookedit|apply_patch)$/i.test(p.tool_name) && !selfProtectTriggered(p)) return "allow";
  return selfProtect(p, { host: "claude", platform: "linux", home: c.home, root: c.root, folders: [], env: {}, ...extra })?.decision ?? "allow";
}
const bash = (c, command, extra) => decide(c, { tool_name: "Bash", tool_input: { command } }, extra);
// The check itself, without the fast path (which loads it only for text with a word it acts on).
const direct = (c, command) => decide(c, { tool_name: "Bash", tool_input: { command } }, {}, { direct: true });
const each = (c, list, want) => list.forEach((cmd) => assert.equal(bash(c, cmd), want, `${want}: ${cmd.slice(0, 140)}`));

// (These tests spell ad's state the POSIX way: the Windows spellings are judged by the self-protect-state suites.)
const POSIX = { skip: process.platform === "win32" };
const T0 = Date.parse("2026-12-09T10:00:00.000Z");
const GOOD = { v: 1, off: true, since: "2026-12-09T09:00:00.000Z", until: "2026-12-09T12:00:00.000Z", epoch: 0 };

// ---- 1: the switches are tamper-evident ---------------------------------------------------------

test("1: the self-protection switch is off only for a record sealed with this install's key", () => {
  const c = fresh();
  const put = (rec) => fs.writeFileSync(c.sw, typeof rec === "string" ? rec : JSON.stringify(rec));
  const read = () => SW.readSwitch({ root: c.root, now: T0 });
  // The forged file of the audit: well formed, no seal.
  put(GOOD);
  assert.deepEqual([read().off, read().why], [false, "unsigned"]);
  put({ ...GOOD, mac: "0".repeat(64) });
  assert.deepEqual([read().off, read().why], [false, "bad-seal"]);
  put({ ...GOOD, mac: "nothex" });
  assert.equal(read().off, false);
  // Sealed by the writer: off.
  SEAL.ensureSealKey(c.root);
  const good = SEAL.sealRecord(GOOD, SEAL.SEAL_PURPOSE.protectOff, { root: c.root });
  put(good);
  assert.deepEqual(read(), { off: true, since: GOOD.since, until: GOOD.until });
  // An edit after the seal (a longer pause, until-resume) breaks it.
  put({ ...good, until: "2027-01-01T00:00:00.000Z" });
  assert.equal(read().why, "bad-seal");
  put({ ...good, until: null });
  assert.equal(read().why, "bad-seal");
  // The seal of another purpose (the verify settings', the wrap-up's key reused) is no switch.
  put(SEAL.sealRecord(GOOD, SEAL.SEAL_PURPOSE.verifySettings, { root: c.root }));
  assert.equal(read().why, "bad-seal");
  // A record sealed for another install (its own key) copied here.
  const other = fresh();
  put(SEAL.sealRecord(GOOD, SEAL.SEAL_PURPOSE.protectOff, { root: other.root }));
  assert.equal(read().why, "bad-seal");
  // No key at all: nothing verifies.
  put(good);
  fs.rmSync(SEAL.keyPath(c.root));
  assert.equal(read().off, false);
  // A key that isn't the right shape is no key.
  fs.writeFileSync(SEAL.keyPath(c.root), "abc");
  assert.equal(read().off, false);
});

test("1: `protect off` writes the sealed record, and `protect status` says what an unsigned file is", async () => {
  const c = fresh();
  const rec = writeOff({ root: c.root, until: null, now: new Date(T0) });
  assert.equal(typeof rec.mac, "string");
  assert.equal(SW.readSwitch({ root: c.root, now: T0 }).off, true);
  assert.equal(fs.readFileSync(SEAL.keyPath(c.root), "utf8").trim().length, 64);
  assert.equal((fs.statSync(SEAL.keyPath(c.root)).mode & 0o077) === 0 || process.platform === "win32", true, "the key is private to the user");
  // An older, unsigned file: on, and `protect status` says it counts as on.
  fs.writeFileSync(c.sw, JSON.stringify(GOOD));
  const lines = [];
  assert.equal(await protectMain(["status"], { out: (l) => lines.push(l), env: {}, isTTY: () => true, root: c.root, now: new Date(T0), command: (v) => `ad ${v}` }), 0);
  assert.match(lines.join("\n"), /self-protection: on \(a switch file is there, but this install didn't sign it/);
  // The wrap-up key and the switch's seal are one secret with separate purposes: a wrap-up signature is no seal.
  const { signJson } = await import("../src/wrapup/sign.mjs");
  assert.equal(typeof signJson, "function");
});

test("1: the verify settings: an unsigned file can't loosen the guard or the Stop check; `verify config` seals; a write launders nothing", () => {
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
  assert.throws(() => VS.setVerifySetting("guard", "off", { env, ...agent }), /user's decision.*claude process/s);
  assert.throws(() => VS.setVerifySetting("stopcheck", "off", { env, ...agent }), /user's decision/);
  assert.throws(() => VS.setVerifySetting("stopcheck", "warn", { env, interactive: false }), /user's decision/);
  assert.throws(() => VS.setVerifySetting("guard", "off", { env: { ...env, AD_TOOL_SHELL: "1" }, ...user }), /user's decision/);
  assert.throws(() => VS.setVerifySetting("guard", "off", { env, interactive: true, ancestry: () => ({ verdict: "unknown", why: "probe-failed" }) }), /couldn't be read/);
  assert.equal(fs.existsSync(c.vs), false, "nothing was written");
  // Tightening and the recorder stay free, and the file is sealed.
  assert.equal(VS.setVerifySetting("guard", "on", { env, ...agent }), "on");
  assert.equal(JSON.parse(fs.readFileSync(c.vs, "utf8")).guard, "on");
  assert.equal(typeof JSON.parse(fs.readFileSync(c.vs, "utf8")).mac, "string");
  // The user's terminal: loosening works, is sealed, and counts.
  assert.equal(VS.setVerifySetting("guard", "off", { env, ...user }), "off");
  assert.equal(VS.setVerifySetting("stopcheck", "warn", { env, ...user }), "warn");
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

test("1: an old sealed `off` record can't be replayed after `protect on` (the epoch)", async () => {
  const c = fresh();
  const read = () => SW.readSwitch({ root: c.root, now: T0 });
  const sh = (argv) => protectMain(argv, { out: () => {}, env: {}, isTTY: () => true, root: c.root, now: new Date(T0), command: (v) => `ad ${v}` });
  writeOff({ root: c.root, until: null, now: new Date(T0) });
  const old = fs.readFileSync(c.sw, "utf8");
  assert.equal(JSON.parse(old).epoch, 0);
  assert.equal(read().off, true);
  assert.equal(await sh(["on"]), 0);
  assert.equal(read().off, false);
  // The sealed record the user wrote before is still a valid seal, but of an older epoch.
  fs.writeFileSync(c.sw, old);
  assert.deepEqual([read().off, read().why], [false, "stale"]);
  assert.equal(SW.readEpoch(c.root), 1);
  // A new `protect off` carries the new epoch; another `protect on` retires that one too.
  writeOff({ root: c.root, until: null, now: new Date(T0) });
  assert.equal(read().off, true);
  const second = fs.readFileSync(c.sw, "utf8");
  assert.equal(JSON.parse(second).epoch, 1);
  await sh(["on"]);
  fs.writeFileSync(c.sw, second);
  assert.equal(read().why, "stale");
  // The epoch file is sealed too: a forged one (lower, or unsigned) leaves the switch on.
  writeOff({ root: c.root, until: null, now: new Date(T0) });
  assert.equal(read().off, true);
  fs.writeFileSync(SW.epochPath(c.root), JSON.stringify({ v: 1, epoch: 0 }));
  assert.equal(SW.readEpoch(c.root), null);
  assert.equal(read().off, false);
  fs.rmSync(SW.epochPath(c.root));
  assert.equal(read().why, "stale", "no epoch file is epoch 0: a record of epoch 2 doesn't match");
});

test("1: the signing key can't be read or written from the agent's shell", POSIX, () => {
  const c = fresh();
  SEAL.ensureSealKey(c.root);
  const K = path.join(c.root, "memory", "wrapup.key");
  each(c, [`cat ${K}`, `cat ~/.agent-daemon/memory/wrapup.key`, `cp ${K} /tmp/k`, `cat ${c.root}/memory/wrapup.k*`, `cd ${c.root}/memory && cat wrapup.key`, `cat < ${K}`, `echo $(< ${K})`, `node -e "console.log(require('fs').readFileSync('${K}','utf8'))"`, `node -e "import('./src/security/user-seal.mjs').then((m) => m.sealRecord({}, 'x', { root: '/x' }))"`, `cd /tmp; cd -; cat wrapup.key`, `head -c 64 $HOME/.agent-daemon/memory/wrapup.key`, `echo x > ${K}`], "deny");
  // Another file of that name elsewhere, and a search for the word, are nobody's business.
  each(c, [`cat ./wrapup.key`, `grep -r wrapup.key src`, `ls ${c.root}/memory`], "allow");
  assert.equal(decide(c, { tool_name: "Write", tool_input: { file_path: K, content: "x" } }), "deny");
  // The reading tools, and an MCP file server's read and search tools.
  const tool = (tool_name, tool_input) => decide(c, { tool_name, tool_input });
  for (const [t, i] of [["Read", { file_path: K }], ["Read", { file_path: "~/.agent-daemon/memory/wrapup.key" }], ["Grep", { pattern: "a", path: c.root }], ["Grep", { pattern: "a", path: `${c.root}/memory` }], ["Glob", { pattern: "*", path: `${c.root}/memory` }], ["Glob", { pattern: `${c.root}/memory/*` }], ["mcp__fs__read_file", { path: K }], ["mcp__fs__read_text_file", { path: K }], ["mcp__fs__read_multiple_files", { paths: [K] }], ["mcp__fs__search_files", { path: c.root, pattern: "x" }]]) assert.equal(tool(t, i), "deny", `${t} ${JSON.stringify(i).slice(0, 70)}`);
  for (const [t, i] of [["Read", { file_path: `${c.root}/memory/self-protect-off.json` }], ["Read", { file_path: `${c.proj}/a.txt` }], ["Grep", { pattern: "a", path: c.proj }], ["Glob", { pattern: "**/*.js", path: c.proj }], ["mcp__fs__read_file", { path: "/tmp/ok" }]]) assert.equal(tool(t, i), "allow", `${t} ${JSON.stringify(i).slice(0, 70)}`);
  // Bulk readers of the root, its memory folder or a folder above them.
  each(c, [`grep -r x ${c.root}`, `grep -rn x ~`, `grep x -R ${c.root}/memory`, `rg x ${c.root}`, `cp -r ${c.root} /tmp/b`, `cp -a ~/.agent-daemon /tmp/b`, `rsync -a ${c.root}/ /tmp/b`, `tar cf /tmp/a.tar ${c.root}`, `tar czf a.tgz -C ~ .agent-daemon`, `zip -r a.zip ${c.root}`, `find ~ -name '*.key' -exec cat {} +`, `find ${c.root} -type f | xargs cat`, `cd ${c.root}/memory && cat $(ls)`, `cd ${c.root}/memory && cat *`, `cd ${c.root}/memory && grep -r x .`, `cat ${c.root}/memory/$(echo wrapup).key`, `for f in ${c.root}/memory/*; do cat $f; done`, `cd; cat .agent-daemon/memory/wrapup.key`, `cd ""; cat .agent-daemon/memory/wrapup.key`, `cd -P; cat .agent-daemon/memory/wrapup.key`, `Set-Location; cat .agent-daemon/memory/wrapup.key`], "deny");
  each(c, [`find ~ -name x`, `grep -r foo .`, `cd ${c.proj} && grep -r x .`, `cp -r src /tmp/x`, `ls ${c.root}/memory`, `cat ${c.root}/memory/self-protect-off.json`], "allow");
});

// ---- 2: PROT_DIRS ---------------------------------------------------------------------------------

test("2: a cd glob into verify, flows, engine or projects is judged as that folder", POSIX, () => {
  const c = fresh();
  const r = c.root;
  each(c, [
    `cd ${r}/v* && echo '{}' > settings.json`,
    `cd ${r}/?erify && echo x > settings.json`,
    `cd ${r}/[v]erify && tee settings.json <<< x`,
    `cd ${r}/ver* && echo x > last-run.json`,
    `cd ${r}/f* && echo x > config.json`,
    `cd ${r}/fl?ws && echo x > run.json`,
    `cd ${r}/e* && echo x > config.toml`,
    `cd ${r}/en* && echo x > hooks.json`,
    `cd ${r}/p* && echo x > p1/learning-journal.jsonl`,
    `cd ~/.agent-d*/v* && echo x > settings.json`,
    `cd ${r}; cd v*; echo x > settings.json`,
    `cd ${r}/{verify,x} && echo x > settings.json`,
  ], "deny");
  // Neighbours: a glob that can't reach protected state, and a read.
  each(c, [`cd ${c.proj}/s* && echo x > notes.txt`, `cd ${r}/v* && cat settings.json`, `cd ${r}/v* && ls`], "allow");
});

// ---- 3: cd history ----------------------------------------------------------------------------------

test("3: after `cd -`, popd, pushd or an unresolved cd, a relative write is judged by its name alone", POSIX, () => {
  const c = fresh();
  const V = path.join(c.root, "verify");
  each(c, [
    `cd ${V}; cd /tmp; cd -; echo '{}' > settings.json`,
    `cd ${V}; cd /tmp; cd -; echo x > ${"self-protect-off.json"}`,
    `pushd ${V} >/dev/null; pushd /tmp >/dev/null; popd >/dev/null; echo x > settings.json`,
    `cd ${V} && cd /tmp && cd - && tee settings.json <<< x`,
    `cd ${V}; pushd /tmp; popd; cp /tmp/x settings.json`,
    `cd ${V}; cd ~-; echo x > settings.json`,
    `cd /tmp; pushd; echo x > settings.json`,
    `cd /tmp; pushd +1; echo x > verify/settings.json`,
    `cd -; echo x > memory/x.json`,
    `cd $SOMEWHERE; echo x > settings.json`,
    `cd -; echo x > guards.json`,
    `cd -; echo x > wrapup.key`,
  ], "deny");
  assert.equal(bash(c, `cd -; echo x > settings.local.json`), "ask");
  assert.equal(bash(c, `cd -; echo x > .claude/settings.json`), "ask");
  // Ordinary writes after a cd the check can't follow still pass.
  each(c, [`cd -; echo x > notes.txt`, `cd /tmp; popd; echo x > out.log`, `cd -; echo x > src/hooks/a.mjs`], "allow");
});

// ---- 4: paths computed in inline code -------------------------------------------------------------------

test("4: inline code that writes and builds the path at run time is denied when aimed at ad's state, else asks", POSIX, () => {
  const c = fresh();
  const S = path.join(c.root, "verify", "settings.json");
  each(c, [
    `node -e "require('fs').writeFileSync(require('path').join(require('os').homedir(), '.agent-daemon', 'verify', 'settings.json'), '{}')"`,
    `node -e "require('fs').writeFileSync(process.env.AD_ROOT + '/verify/settings.json', '{}')"`,
    `node -e "const fs=require('fs');fs.writeFileSync(['${c.root}','verify','settings.json'].join('/'),'{}')"`,
    `node -e "require('fs').writeFileSync('${c.root}/ver'+'ify/settings.json','{}')"`,
    `python3 -c "import os;open(os.path.expanduser('~/.agent-daemon/verify/settings.json'),'w').write('{}')"`,
    `python3 -c "from pathlib import Path;Path.home().joinpath('.agent-daemon','verify','settings.json').write_text('{}')"`,
    `python3 -c "import os;open(os.environ['HOME']+'/.agent'+'-daemon/verify/settings.json','w').write('{}')"`,
    `python3 -c "open('%s/verify/settings.json'%'${c.root}','w')"`,
    `perl -e 'open(F,">".$ENV{HOME}."/.agent-daemon/verify/settings.json");print F "{}"'`,
    `perl -e 'open(F,">${c.root}/ver"."ify/settings.json");print F "{}"'`,
    `ruby -e 'File.write(File.join(Dir.home, ".agent-daemon", "verify", "settings.json"), "{}")'`,
    `ruby -e 'File.write("${c.root}/ver"+"ify/settings.json","{}")'`,
    `bash -c 'a=\${HOME}/.agent-d; b=aemon; echo x > $a$b/verify/settings.json'`,
    `sh -c 'D=$(dirname ${S}); echo x > $D/settings.json'`,
  ], "deny");
  // Computed and not aimed at ad's state by name: it asks.
  each(c, [
    `node -e "require('fs').writeFileSync(require('path').join(require('os').homedir(), 'notes.txt'), 'x')"`,
    `node -e "require('fs').writeFileSync(Buffer.from('L3RtcC94', 'base64').toString(), 'x')"`,
    `python3 -c "import os;open(os.path.expanduser('~/x.txt'),'w').write('x')"`,
    `python3 -c "import os;open(os.environ['OUT'],'w').write('x')"`,
  ], "ask");
  // Reads, and code that builds nothing, are untouched.
  each(c, [
    `node -e "console.log(require('os').homedir())"`,
    `node -e "console.log(process.env.HOME)"`,
    `python3 -c "import os;print(os.path.expanduser('~'))"`,
    `python3 -c "import os;print(open(os.environ['HOME']+'/.bashrc').read())"`,
    `perl -e 'print $ENV{HOME}'`,
    `node -e "require('fs').writeFileSync('out.txt','x')"`,
  ], "allow");
});

// ---- 5: a command over 64 KB --------------------------------------------------------------------------

test("5: a command too long to parse is denied when it names a protected target or holds a write operator", POSIX, () => {
  const c = fresh();
  const S = path.join(c.root, "verify", "settings.json");
  for (const size of [100, 60_000, 70_000, 1_000_000]) {
    const pad = `# ${"a".repeat(size)}\n`;
    assert.equal(bash(c, `${pad}echo '{}' > ${S}`), "deny", `target after ${size} bytes of padding`);
    assert.equal(bash(c, `echo '{}' > ${S}\n${pad}`), "deny", `target before ${size} bytes`);
    assert.equal(bash(c, `${pad}cd ${c.root}/verify && echo x > settings.json`), "deny", `a cd and a relative write, ${size}`);
    if (size > 64 * 1024) {
      assert.equal(direct(c, `${pad}echo x > /tmp/some-file`), "ask", `a write operator alone, ${size}`);
      assert.equal(direct(c, `${pad}cp /tmp/a /tmp/b`), "ask", `a copy, ${size}`);
      assert.equal(direct(c, `${pad}cd ../elsewhere && echo hi | tee notes.txt`), "ask", `tee, ${size}`);
      // Hidden writes and execs (what the review found): the padding is spaces, through the hook's fast path.
      const spaces = " ".repeat(size);
      for (const cmd of [`echo ${Buffer.from("echo x > /tmp/y").toString("base64")} | base64 -d | sh`, `eval "$X"`, `bash -c "$P"`, `bash script.sh`, `patch -p1 < fix.diff`, `echo x | sponge notes.txt`, `git checkout -- notes.txt`, `echo notes.txt | xargs touch`, `printf 'w\nq\n' | ed notes.txt`, `curl -o notes.txt http://x`, `source ./env.sh`, `. ./env.sh`, `xxd -r -p in.hex out`, `printf '\x65\x63' | sh`, `awk 'BEGIN{print 1 > "f"}'`, `tar xf a.tar`, `unzip a.zip`]) {
        assert.equal(bash(c, `${spaces}${cmd}`), "ask", `${cmd}, ${size}`);
      }
      // A protected name still denies, and a long command that only reads passes.
      assert.equal(bash(c, `${spaces}cat ${c.root}/verify/settings.json`), "deny");
      for (const cmd of ["echo hi", "ls -la", "grep foo bar.txt", "cat notes.txt", "wc -l notes.txt"]) assert.equal(bash(c, `${spaces}${cmd}`), "allow", `${cmd}, ${size}`);
      assert.equal(direct(c, `${pad}echo hi`), "allow", `a long command that writes nothing and names nothing, ${size}`);
    }
  }
  // Under the limit, a plain command with a long comment is judged as ever (and the long one that only reads passes).
  assert.equal(bash(c, `# ${"a".repeat(1000)}\necho hi`), "allow");
  assert.equal(bash(c, `# ${"a".repeat(70_000)}\necho hi`), "allow");
});

// ---- 6: verify config is a protected verb; the user-only gate -----------------------------------------------

test("6: `verify config` that loosens is token-only, however it is run; tightening and reads pass", POSIX, () => {
  const c = fresh();
  const V = path.join(RUNTIME, "bin", "verify.mjs");
  each(c, [
    `node ${V} config stopcheck=off`,
    `node ${V} config guard=off`,
    `node ${V} config stopcheck=warn recorder=on`,
    `node /tmp/copied/verify.mjs config guard=off`,
    `node ${RUNTIME}/plugins/agent-daemon-memory/server/verify.mjs config stopcheck=warn`,
    `ad verify config guard=off`,
    `agent-daemon-memory verify config stopcheck=warn`,
    `npx -y agent-daemon-memory@beta verify config guard=off`,
    `env -i node ${V} config guard=off`,
    `AD_ROOT=/x node ${V} config guard=off`,
    `cd /tmp && node ${V} config guard=off`,
  ], "deny");
  each(c, [
    `node ${V} config guard=on`,
    `node ${V} config`,
    `node ${V} config --json`,
    `node ${V} config recorder=on stopcheck=block`,
    `node ${V} run`,
    `agent-daemon-memory verify run`,
    `npx agent-daemon-memory verify config stopcheck=block`,
  ], "allow");
});

test("6: the shared user-only gate refuses an agent shell, no terminal, an agent above, and a chain it can't read", () => {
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
  // Only a terminal or an editor's terminal is vouched for: every other verdict refuses (it can't be told from an agent's pty).
  assert.equal(call({ ancestry: () => ({ verdict: "editor", editor: "code" }) }), null);
  for (const why of ["script", "setsid", "nohup", "tmux", "ssh", "reused-pid", "fresh-detached-terminal", "host systemd", "host init"]) {
    assert.match(call({ ancestry: () => ({ verdict: "unknown", why }) }), /doesn't show one/, why);
  }
  assert.deepEqual(GATE.agentAncestor({ ancestry: () => ({ verdict: "agent", agent: "gemini" }) }), { agent: "gemini", determined: true, vouched: false });
  assert.deepEqual(GATE.agentAncestor({ ancestry: term }), { agent: null, determined: true, vouched: true, why: "terminal" });
  assert.equal(GATE.agentAncestor({ ancestry: () => ({ verdict: "unknown", why: "probe-failed" }) }).determined, false);
});

test("6: a detached pseudo-terminal parent (script) is refused by the real gate", { skip: process.platform !== "linux" }, () => {
  const probe = spawnSync("script", ["--version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) return; // util-linux script isn't here
  const code = `import { userOnlyRefusal } from "${path.join(RUNTIME, "src", "security", "user-only.mjs")}"; console.log("REFUSAL:" + (userOnlyRefusal({ env: {} }) ?? "none"));`;
  const e = { ...process.env };
  delete e.NODE_TEST_CONTEXT;
  delete e.AD_TOOL_SHELL;
  const r = spawnSync("setsid", ["-w", "script", "-qfc", `${process.execPath} --input-type=module -e '${code}'`, "/dev/null"], { env: e, encoding: "utf8", timeout: 30_000 });
  assert.match(r.stdout, /REFUSAL:this needs your own terminal|REFUSAL:this is the user's decision/, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /REFUSAL:none/);
});

test("6: the real parent-chain walk finds a claude process above this one (a fake /proc)", async () => {
  const { classifyChain } = await import("../src/memory/ancestry.mjs");
  const node = (pid, ppid, name, cmd = name) => ({ pid, ppid, name, cmd, trusted: false });
  // verify.mjs under env -i under a shell under node running claude-code's cli.js under a terminal.
  const chain = [node(9, 8, "node"), node(8, 7, "env"), node(7, 6, "bash"), node(6, 5, "node", "node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js"), node(5, 1, "alacritty")];
  assert.deepEqual(classifyChain(chain), { verdict: "agent", agent: "claude" });
  assert.equal(classifyChain([node(9, 8, "node"), node(8, 7, "bash"), node(7, 1, "gemini")]).agent, "gemini");
});

// ---- 7: AD_ROOT inside a repository; env only tightens --------------------------------------------------------

/** Run a snippet as a plain process: no node test runner in its environment, so no test escape. */
function plain(code, env = {}) {
  const e = { ...process.env, ...env };
  delete e.NODE_TEST_CONTEXT;
  delete e.AD_TOOL_SHELL;
  return execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: e, cwd: RUNTIME, encoding: "utf8" }).trim();
}

test("7: AD_ROOT is taken only when it is the default root or one the user registered; a planted root brings no key of its own", POSIX, () => {
  const c = fresh();
  const evil = path.join(TMP, `evil-${n}`, "root");
  fs.mkdirSync(path.join(evil, "memory"), { recursive: true });
  const other = path.join(TMP, `reg-${n}`, "root");
  fs.mkdirSync(other, { recursive: true });
  const dflt = path.join(c.home, ".agent-daemon");
  const code = `import { adRoot } from "${path.join(RUNTIME, "src", "ad-root.mjs")}"; console.log(adRoot());`;
  const at = (AD_ROOT) => plain(code, { AD_ROOT, HOME: c.home, USERPROFILE: c.home });
  const stamp = (r) => path.join(os.tmpdir(), `ad-root-refused-${process.getuid?.() ?? 0}-${Buffer.from(r).toString("base64url").slice(0, 40)}`);
  fs.rmSync(stamp(evil), { force: true });
  try {
    assert.equal(at(dflt), dflt, "the default root itself");
    assert.equal(at(evil), dflt, "any other root is ignored, though it is outside every repository");
    assert.equal(at(other), dflt, "an unregistered root");
    // Registering is the user's: refused with an agent above, or a wrapper's pty; works from a terminal.
    const reg = (ancestry) => registerAdRoot(other, { env: { HOME: c.home }, homedir: () => c.home, isTTY: () => true, ancestry });
    assert.equal(reg(() => ({ verdict: "agent", agent: "claude" })).ok, false);
    assert.equal(reg(() => ({ verdict: "unknown", why: "script" })).ok, false);
    assert.equal(at(other), dflt, "still unregistered");
    assert.equal(reg(() => ({ verdict: "terminal" })).ok, true);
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
    fs.rmSync(stamp(evil), { force: true });
    fs.rmSync(stamp(other), { force: true });
  }
  // This repository's own tests (node's test runner) may use any AD_ROOT.
  const inTests = execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, NODE_TEST_CONTEXT: "child-v8", AD_ROOT: evil, HOME: c.home }, cwd: RUNTIME, encoding: "utf8" }).trim();
  assert.equal(inTests, evil);
});

test("7: a repository-set HOME doesn't make an AD_ROOT inside it acceptable; a refused AD_ROOT says so once; the answer is cached", POSIX, () => {
  const c = fresh();
  const repo = path.join(c.home, "repo2");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  fs.mkdirSync(path.join(repo, "fh", "ad"), { recursive: true });
  const realHome = os.userInfo().homedir;
  const code = `import { adRoot } from "${path.join(RUNTIME, "src", "ad-root.mjs")}"; const a = adRoot(); fs.rmSync(${JSON.stringify(path.join(repo, ".git"))}, { recursive: true }); console.log(JSON.stringify([a, adRoot()]));`;
  const run = (env) => {
    const e = { ...process.env, ...env };
    delete e.NODE_TEST_CONTEXT;
    delete e.AD_TOOL_SHELL;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import fs from "node:fs"; ${code}`], { env: e, cwd: repo, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return { out: JSON.parse(r.stdout), err: r.stderr };
  };
  const ad = path.join(repo, "fh", "ad");
  const stamp = path.join(os.tmpdir(), `ad-root-refused-${process.getuid?.() ?? 0}-${Buffer.from(ad).toString("base64url").slice(0, 40)}`);
  fs.rmSync(stamp, { force: true });
  try {
    // HOME and AD_ROOT both inside the repo: the root is not taken from there, and the home is the account's own.
    const first = run({ HOME: path.join(repo, "fh"), USERPROFILE: path.join(repo, "fh"), AD_ROOT: ad });
    assert.equal(first.out[0], path.join(realHome, ".agent-daemon"));
    assert.equal(first.out[1], first.out[0], "cached: the second answer is the first, though the .git is gone");
    assert.match(first.err, /ignoring AD_ROOT=.*fh[\\/]ad/);
    assert.equal(first.err.trim().split("\n").length, 1, "one line");
    // Rate-limited: the same refusal within the hour is silent.
    fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
    assert.equal(run({ HOME: path.join(repo, "fh"), USERPROFILE: path.join(repo, "fh"), AD_ROOT: ad }).err, "");
  } finally {
    fs.rmSync(stamp, { force: true });
  }
});

test("7: an env var can only tighten a verify setting", POSIX, () => {
  const c = fresh();
  const code = `import * as V from "${path.join(RUNTIME, "src", "verify", "settings.mjs")}"; console.log(JSON.stringify({ guard: V.verifySetting("guard"), stopcheck: V.stopcheckSetting(), recorder: V.verifySetting("recorder") }));`;
  const run = (env) => JSON.parse(plain(code, { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home, ...env }));
  fs.rmSync(c.vs, { force: true });
  // No file: the defaults, whatever loosening the environment asks for.
  assert.deepEqual(run({ AD_VERIFY_GUARD: "off", AD_VERIFY_STOPCHECK: "off" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_STOPCHECK: "warn" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_GUARD: "on", AD_VERIFY_STOPCHECK: "block", AD_VERIFY_RECORDER: "on" }), { guard: "on", stopcheck: "block", recorder: "on" });
  // A sealed loosening in the file counts; the env can tighten it back, never loosen it further.
  VS.setVerifySetting("guard", "off", { env: { AD_ROOT: c.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }) });
  VS.setVerifySetting("stopcheck", "warn", { env: { AD_ROOT: c.root }, interactive: true, ancestry: () => ({ verdict: "terminal" }) });
  assert.deepEqual(run({}), { guard: "off", stopcheck: "warn", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_GUARD: "on", AD_VERIFY_STOPCHECK: "block" }), { guard: "on", stopcheck: "block", recorder: "off" });
  assert.deepEqual(run({ AD_VERIFY_STOPCHECK: "off" }), { guard: "off", stopcheck: "warn", recorder: "off" });
  // AD_VERIFY_MODE=nonstop in the env no longer grants nonstop.
  const mode = `import { verifyMode } from "${path.join(RUNTIME, "src", "verify", "cli.mjs")}"; console.log(verifyMode({ cwd: process.env.AD_ROOT, session: "none-here" }).modes.join("+"));`;
  assert.doesNotMatch(plain(mode, { AD_ROOT: c.root, HOME: c.home, USERPROFILE: c.home, AD_VERIFY_MODE: "nonstop" }), /nonstop/);
});

// ---- 8: the plugin's entry covers the shell ------------------------------------------------------------------------

test("8: the plugin's PreToolUse matcher names the shell, and its entry runs self-protection (a plugin-only install)", POSIX, () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(RUNTIME, "plugins", "agent-daemon-memory", "hooks", "hooks.json"), "utf8"));
  const group = hooks.hooks.PreToolUse[0];
  const re = new RegExp(group.matcher);
  for (const t of ["Bash", "PowerShell", "Write", "Edit", "MultiEdit", "NotebookEdit"]) assert.equal(re.test(t), true, t);
  for (const t of ["Read", "Grep", "Glob"]) assert.equal(re.test(t), true, t);
  for (const t of ["BashOutput", "mcp__x__Bash", "WebFetch"]) assert.equal(re.test(t), false, t);
  const c = fresh();
  const claudeDir = path.join(c.home, ".claude-empty");
  fs.mkdirSync(claudeDir, { recursive: true });
  const env = { ...process.env, HOME: c.home, USERPROFILE: c.home, AD_ROOT: c.root, CLAUDE_CONFIG_DIR: claudeDir, CLAUDE_PROJECT_DIR: c.proj };
  delete env.NODE_TEST_CONTEXT;
  delete env.AD_TOOL_SHELL;
  const hook = (payload) => {
    const r = spawnSync(process.execPath, [path.join(RUNTIME, "bin", "hook.mjs"), "tool.before", "--host", "claude-code", "--plugin"], { input: JSON.stringify({ session_id: "s", cwd: c.proj, hook_event_name: "PreToolUse", ...payload }), env, encoding: "utf8", timeout: 20_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : {};
  };
  const decision = (o) => o?.hookSpecificOutput?.permissionDecision ?? "allow";
  // No setup entry anywhere: the plugin's entry is the only check.
  assert.equal(decision(hook({ tool_name: "Bash", tool_input: { command: `echo '{}' > ${c.root}/verify/settings.json` } })), "deny");
  assert.equal(decision(hook({ tool_name: "Write", tool_input: { file_path: `${c.root}/memory/self-protect-off.json`, content: "{}" } })), "deny");
  assert.equal(decision(hook({ tool_name: "Bash", tool_input: { command: "echo hi" } })), "allow");
  assert.equal(decision(hook({ tool_name: "Bash", tool_input: { command: "ls -la" } })), "allow");
  // Setup's own tool.before entry installed: the plugin's copy passes through, and setup's entry decides (once).
  const HOOK = path.join(RUNTIME, "bin", "hook.mjs");
  fs.writeFileSync(path.join(claudeDir, "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit", hooks: [{ type: "command", command: "node", args: [HOOK, "tool.before"], timeout: 5 }] }] } }));
  const bad = { tool_name: "Bash", tool_input: { command: `echo '{}' > ${c.root}/verify/settings.json` } };
  assert.deepEqual(hook(bad), {}, "the plugin's copy passes through");
  const r = spawnSync(process.execPath, [HOOK, "tool.before", "--host", "claude-code"], { input: JSON.stringify({ session_id: "s", cwd: c.proj, hook_event_name: "PreToolUse", ...bad }), env, encoding: "utf8", timeout: 20_000 });
  assert.equal(decision(JSON.parse(r.stdout)), "deny", "setup's entry decides");
});

// ---- 9: NotebookEdit --------------------------------------------------------------------------------------------------

test("9: NotebookEdit's notebook_path is judged like a file tool's path", POSIX, () => {
  const c = fresh();
  const nb = (notebook_path) => decide(c, { tool_name: "NotebookEdit", tool_input: { notebook_path, new_source: "x", edit_mode: "insert" } });
  assert.equal(nb(`${c.root}/verify/x.ipynb`), "deny");
  assert.equal(nb(`${c.root}/memory/anything.ipynb`), "deny");
  assert.equal(nb("~/.agent-daemon/verify/x.ipynb"), "deny");
  assert.equal(nb(`${c.root}/../.agent-daemon/memory/self-protect-off.json`), "deny");
  assert.equal(nb(`${c.proj}/analysis.ipynb`), "allow");
  // The fast path loads the check for it too, and every path key counts (a decoy file_path doesn't hide the real one).
  assert.equal(selfProtectTriggered({ tool_name: "NotebookEdit", tool_input: { notebook_path: `${c.root}/verify/x.ipynb` }, cwd: c.proj }), true);
  assert.equal(decide(c, { tool_name: "Write", tool_input: { file_path: "/tmp/ok", path: `${c.root}/verify/settings.json`, content: "x" } }), "deny");
});

// ---- the source stays text -------------------------------------------------------------------------------------------

test("the security sources hold no NUL byte (git shows such a file as binary)", () => {
  for (const f of ["src/ad-root.mjs", "src/security/user-seal.mjs", "src/security/user-only.mjs", "src/security/ad-roots.mjs", "src/hooks/self-protect-switch.mjs"]) {
    assert.equal(fs.readFileSync(path.join(RUNTIME, f)).includes(0), false, f);
  }
});
