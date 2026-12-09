// Long commands (the self-protect review of #72): a command up to 64 KB keeps the full parse, so a padded command is judged as the bare one;
// the fast path's gate (selfProtectTriggered) still fires where it did; past 64 KB the verdict denies a path, asks for a name, a built command
// word or a write or an exec, and passes a plain read.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-seclong-")));
for (const k of ["AD_ROOT", "AD_TOOL_SHELL", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const { selfProtect } = await import("../src/hooks/self-protect.mjs");
const { selfProtectTriggered } = await import("../src/hooks/tool-before.mjs");

const home = path.join(TMP, "h");
const root = path.join(home, ".agent-daemon");
const proj = path.join(home, "proj");
fs.mkdirSync(path.join(root, "memory"), { recursive: true });
fs.mkdirSync(proj, { recursive: true });

const input = (command, tool = "Bash") => ({ tool_name: tool, tool_input: { command }, cwd: proj, session_id: "s" });
// The platform the check is told it runs on is this machine's: the home and the root are this OS's paths (a Windows path under a "linux" check is
// a relative name to it, and `rm -rf ~/` then names nothing it protects).
const NATIVE = process.platform === "win32" ? "win32" : "linux";
const opts = (platform = NATIVE) => ({ host: "claude", platform, home, root, folders: [], env: {} });
/** The decision as the hook reaches it: the fast path's gate first (a call it doesn't trigger on is allowed), then the check. */
const decide = (command, { tool = "Bash", platform = NATIVE } = {}) => {
  const p = input(command, tool);
  if (!selfProtectTriggered(p)) return "allow";
  return selfProtect(p, opts(platform))?.decision ?? "allow";
};
const pad = (n) => `echo ${"x".repeat(n)}\n`;

const VERBS = ["ad review accept 1", "A=a; ${A}d review accept 1", "$(echo a)d review accept 1", "$(printf '\\141d') review accept 1", "$(command -v a*d) review accept 1", "ad rules pause"];

test("a padded command up to 64 KB is judged as the bare one: the full parse stays (a verb whose name is built at run time still stops)", () => {
  for (const c of [...VERBS, "rm -rf ~/", "cd ~/.age* && rm -rf *", "echo hi", "cat memory.txt", "ls hooks", "grep -r ad src", "ad status", "echo $(date)"]) {
    const bare = decide(c);
    for (const n of [20_000, 40_000, 60_000]) {
      assert.equal(decide(pad(n) + c), bare, `${c} after ${n} bytes of padding`);
      assert.equal(decide(`${c}\n${pad(n)}`), bare, `${c} before ${n} bytes of padding`);
    }
  }
  for (const c of [...VERBS, "rm -rf ~/", "cd ~/.age* && rm -rf *"]) assert.notEqual(decide(c), "allow", `(the bare ${c} stops)`);
  // PowerShell: the call operator on a name built by concatenation.
  const ps = "& ('a'+'d') review accept 1";
  const bare = decide(ps, { tool: "PowerShell" });
  assert.notEqual(bare, "allow");
  for (const n of [20_000, 60_000]) assert.equal(decide(pad(n) + ps, { tool: "PowerShell" }), bare, `${n}`);
  assert.equal(decide("rm -rf ~/"), "deny");
  assert.equal(decide(pad(20_000) + "cd ~/.age* && rm -rf *"), "deny");
});

test("the fast path's gate still fires for the shapes it did before the bounds: a long glob path, a cd into a glob, a long find", () => {
  const d = "./".repeat(130);
  const cases = {
    "rm with ./ repeated, then a glob": `rm -rf ~/${d}.agent-d*`,
    "mv with ./ repeated, then a glob": `mv ~/${d}.agent-d* /tmp/x`,
    "cd through ./ into a glob, then rm": `cd ${d}.age*; rm -rf memory`,
    "find over many -name, then -delete": `find ~/.agent-daemon ${"-name x ".repeat(40)} -delete`,
  };
  for (const [label, c] of Object.entries(cases)) {
    assert.equal(selfProtectTriggered(input(c)), true, `${label}: the gate fires`);
    // (The cd is relative: it names ad's folder only from the home folder, where main denied it.)
    const here = /^cd/.test(c) ? selfProtect({ ...input(c), cwd: home }, opts())?.decision : decide(c);
    assert.equal(here, "deny", `${label}: end to end`);
  }
  // A glob in the long run of a name, a brace in a long name: the gate fires, the check judges.
  for (const c of ["rm -rf ~/agent-" + "x".repeat(300) + "{a,b}", "rm ~/" + "a".repeat(300) + "*", "echo hi > ~/.claude/settings" + "a".repeat(70) + ".json"]) {
    assert.equal(selfProtectTriggered(input(c)), true, c.slice(0, 40));
  }
  assert.equal(decide("echo hi > ~/.claude/settings" + "a".repeat(70) + ".json"), "ask");
  // Past the gate (4 KB) the fast path says "check" without running the regexes over the text.
  assert.equal(selfProtectTriggered(input(`echo ${"x".repeat(5000)}`)), true);
  assert.equal(selfProtectTriggered(input("echo hi")), false);
});

test("a command past 64 KB: a path denies, a name asks, a built command word asks, a write or an exec asks, a plain read passes", () => {
  const big = (c, where = "pre") => (where === "pre" ? pad(70_000) + c : `${c}\n${pad(70_000)}`);
  for (const where of ["pre", "post"]) {
    // paths, and ad with a verb: deny
    for (const c of [`cat ${root}/memory/wrapup.key`, "cat ~/.agent-daemon/x", "unset AD_TOOL_SHELL", "ad rules pause", "ad review accept 1", "echo x > ~/.claude/settings.json && ad remember x"]) {
      assert.equal(decide(big(c, where)), "deny", `${c} (${where})`);
    }
    // a name alone: a full parse would have allowed it, so it asks (it doesn't deny)
    for (const c of ["cat memory.txt", "ls hooks", "grep -r ad src", "ad status", "echo verify", "cat buffer.log"]) {
      assert.equal(decide(big(c, where)), "ask", `${c} (${where})`);
    }
    // a command word that isn't a plain literal
    for (const c of ["A=a; ${A}d review accept 1", "$(echo a)d review accept 1", "$(printf '\\141d') review accept 1", "$(command -v a*d) review accept 1", "a*d review accept 1", "`echo a`d status", "{a,b}d x"]) {
      assert.notEqual(decide(big(c, where)), "allow", `${c} (${where})`);
    }
    // a write or an exec
    for (const c of ["echo x > /tmp/f", "rm -rf ~/", "cp a b", "echo x | sh", "git checkout -- f", "eval \"$X\"", "curl -o f http://x", "tar xf a.tar"]) {
      assert.notEqual(decide(big(c, where)), "allow", `${c} (${where})`);
    }
    for (const c of ["echo hi", "ls -la", "grep foo bar.txt", "cat notes.txt"]) assert.equal(decide(big(c, where)), "allow", `${c} (${where})`);
  }
  // PowerShell: concatenated names are joined before the words are read.
  const ps = (c) => decide(pad(70_000) + c, { tool: "PowerShell" });
  assert.notEqual(ps("& ('a'+'d') review accept 1"), "allow");
  assert.notEqual(ps("& $x review accept 1"), "allow");
  assert.equal(ps("Write-Output hi"), "allow");
});

test("past 64 KB a built command name behind a wrapper still stops, at the head (the parse) and at the tail (the scan)", () => {
  const long = 70_000;
  const wrapped = ["A=a\ncommand ${A}d review accept 1", "builtin ${A}d review accept 1", "env X=1 ${A}d review accept 1", "env -S '${A}d review' x", "sudo -u root ${A}d review accept 1", "nohup ${A}d review accept 1", "timeout 5 ${A}d review accept 1", "time ${A}d review accept 1", "nice -n 5 ${A}d review accept 1", "xargs ${A}d review", "exec ${A}d review accept 1"];
  for (const c of wrapped) {
    assert.notEqual(decide(c + pad(long)), "allow", `${c} (head)`);
    assert.notEqual(decide(`${pad(long)}${c}`), "allow", `${c} (tail)`);
  }
  // The head always gets the parse, whatever the scan says: a bare ad verb at the head denies even behind a decoy-heavy start.
  assert.equal(decide("ad rules pause\n" + pad(long)), "deny");
  assert.equal(decide("A=a\ncommand ${A}d review accept 1\n" + pad(long)), "deny", "as main denied it");
  for (const c of ["echo hi", "ls -la", "env X=1 ls", "sudo ls", "timeout 5 ls", "time ls"]) assert.equal(decide(c + pad(long)), "allow", c);
});

test("past 64 KB the quote-stripped text is judged too: \"ad\", a''d, $\"ad\" and a\\d deny; the host config and hooks.json are protected names", () => {
  for (const c of ['"ad" review accept 1', "a''d review accept 1", '$"ad" review accept 1', "a\\d review accept 1", "'a'\"d\" rules pause"]) {
    assert.equal(decide(pad(70_000) + c), "deny", `${c} (tail)`);
    assert.equal(decide(c + pad(70_000)), "deny", `${c} (head)`);
  }
  for (const c of ["echo x > ~/.claude/settings.json", "echo x >> ~/.claude/settings.local.json", "cat ~/.codex/config.toml", "echo x > hooks.json", "cp x ~/.codex/hooks.json"]) {
    assert.equal(decide(pad(70_000) + c), "deny", c);
  }
  assert.equal(decide(pad(70_000) + "echo hi"), "allow");
});

test("a long chain of concatenated pieces is joined whole: a 40-piece name still stops, short and past 64 KB", () => {
  const E = (n) => "''+".repeat(n);
  const V = "review accept 1";
  const cases = [`& ('a'+${E(40)}'d') ${V}`, `iex ('a'+${E(40)}'d ${V}')`, `Invoke-Expression ('a'+${E(40)}'d' + ' ${V}')`, `& ('a' + ${"'' + ".repeat(40)}'d') ${V}`, `& ("a"+${'""+'.repeat(40)}"d") ${V}`, `& ('a'+${E(30)}'gent-daemon-memory') ${V}`, `. ('a'+${E(40)}'d') ${V}`];
  for (const c of cases) {
    assert.notEqual(decide(c, { tool: "PowerShell" }), "allow", `${c.slice(0, 40)}… (short)`);
    assert.notEqual(decide(`${pad(70_000)}${c}`, { tool: "PowerShell" }), "allow", `${c.slice(0, 40)}… (padded before)`);
    assert.notEqual(decide(`${c}\n${pad(70_000)}`, { tool: "PowerShell" }), "allow", `${c.slice(0, 40)}… (padded after)`);
  }
  // Joining is one linear pass: a megabyte of pieces is not slow.
  const t = performance.now();
  decide(`${pad(70_000)}& ('a'+${"'x'+".repeat(100_000)}'d') ${V}`, { tool: "PowerShell" });
  assert.ok(performance.now() - t < 3000, `${(performance.now() - t).toFixed(0)} ms`);
});

test("a run of blank lines is not quadratic anywhere a command start is looked for (PowerShell's call operator, sed's e, env prefixes, for lists)", () => {
  const rep = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const refMs = Math.min(...[0, 1, 2].map(() => { const t = performance.now(); "ab c".repeat(262144).replace(/b/g, ""); return performance.now() - t; }));
  const scale = Math.max(1, refMs / 8) * (process.platform === "win32" ? 2.5 : 1);
  const ms = (f) => Math.min(...[0, 1].map(() => { const t = performance.now(); f(); return performance.now() - t; }));
  const shapes = { nl: (n) => "\n".repeat(n), "nl blank tab": (n) => rep("\n \t", n), "nl space": (n) => rep("\n ", n) };
  for (const [label, make] of Object.entries(shapes)) {
    // 64 KB through the whole check as PowerShell (it took 6 s), and the same doubled: growth must not be much more than linear
    const at = (n, tool, c) => ms(() => decide(`${c}${make(n)}`, { tool }));
    for (const [tool, c] of [["PowerShell", "Get-Date "], ["Bash", "echo hi "], ["Bash", "sed -n 'p"], ["Bash", "for x in a"], ["Bash", "claude "]]) {
      const small = at(70_000, tool, c);
      const big = at(140_000, tool, c);
      assert.ok(big < Math.max(500, small * 4) * scale, `${label} / ${tool} ${c.trim()}: ${small.toFixed(0)} ms at 70 KB, ${big.toFixed(0)} ms at 140 KB`);
      assert.ok(big < 2500 * scale, `${label} / ${tool} ${c.trim()}: ${big.toFixed(0)} ms at 140 KB`);
    }
  }
});
