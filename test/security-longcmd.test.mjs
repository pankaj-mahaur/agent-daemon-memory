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

test("past 64 KB a built command word after a keyword or a long wrapper chain asks, at the head (the parse) and the tail (the scan)", () => {
  const A = "${A}d review accept 1";
  const chain = "command builtin nohup nice time exec setsid env sudo timeout env -i ";
  const cases = [`! ${A}`, `if ${A}; then :; fi`, `for i in 1; do ${A}; done`, `while ${A}; do :; done`, `until ${A}; do :; done`, `if true; then ${A}; fi`, `if x; then :; elif ${A}; then :; fi`, `if x; then :; else ${A}; fi`,
    chain + A, `${chain}${chain}${A}`, "sudo -u root " + A, "env -i FOO=1 " + A, "nice -n 5 timeout -s KILL 5 env -C /tmp " + A, "$(echo a)d x", "`echo a`d x"];
  for (const c of cases) {
    assert.notEqual(decide(c + pad(70_000)), "allow", `${c} (head)`);
    assert.notEqual(decide(`${pad(70_000)}${c}`), "allow", `${c} (tail)`);
    // The short-command parser reads these too (it asks): a 10-wrapper chain is not a gap there.
    if (/review/.test(c)) assert.notEqual(decide(c), "allow", `${c} (short)`);
  }
  // The short parser stops reading a wrapper chain at about 12 words: a chain of 13 or 40 words with a built name and a verb at the end asks too.
  for (const n of [13, 20, 40]) {
    for (const w of ["env", "command", "sudo", "nohup", "time"]) assert.notEqual(decide(`${w} `.repeat(n) + A), "allow", `${w} x ${n}`);
  }
  assert.equal(decide("env ".repeat(30) + "ls"), "allow");
  // Plain control flow and wrappers around literal commands pass.
  for (const c of ["! ls", "if true; then echo hi; fi", "for i in 1 2; do echo $i; done", "while read l; do echo $l; done", "time ls", "sudo -u root ls", "env -i FOO=1 ls", chain.replace("exec ", "") + "ls"]) {
    assert.equal(decide(`${pad(70_000)}${c}`), "allow", `${c} (tail)`);
  }
});

// ---- the general rule (a built word directly before one of ad's verbs, wherever it sits) -------------------------------------------

const V = "review accept 1";
const B = "${A}d";
const GENERAL = {
  "case pattern": `case x in x) ${B} ${V};; esac`, "case, lines": `case x in\n x)\n ${B} ${V}\n ;;\nesac`, "case, paren": `case x in (x) ${B} ${V};; esac`,
  "stderr redirect": `2>&1 ${B} ${V}`, "stdout redirect": `>/dev/null ${B} ${V}`, "stdin redirect": `</dev/null ${B} ${V}`, "stderr to null": `2>/dev/null ${B} ${V}`,
  "find -exec": `find . -exec ${B} ${V} \;`, flock: `flock /tmp/l ${B} ${V}`, unshare: `unshare -r ${B} ${V}`, ssh: `ssh h ${B} ${V}`, watch: `watch ${B} ${V}`,
  "sudo --": `sudo -- ${B} ${V}`, "env --": `env -- ${B} ${V}`, "xargs -I": `echo x | xargs -I{} ${B} ${V}`, "command -p": `command -p ${B} ${V}`, "stdbuf": `stdbuf -oL ${B} ${V}`, strace: `strace -f ${B} ${V}`,
  alias: `alias q=${B}; q ${V}`, "alias, quoted": `alias q='${B}'; q ${V}`, "function body": `f() { ${B} ${V}; }; f`, "pipe": `echo x | ${B} ${V}`, "line continuation": `true \\\n${B} ${V}`,
  "glob name": `a*d ${V}`, "brace name": `{a,b}d ${V}`, "backtick name": `\`echo a\`d ${V}`, "wide verbs (memory)": `${B} memory export`, "forget": `x | ${B} forget 3`,
};

test("the general rule: a word with $, a backtick, a brace or a glob directly before one of ad's verbs asks, short or padded before or after 64 KB", () => {
  for (const [label, c] of Object.entries(GENERAL)) {
    const text = `A=a\n${c}`;
    const wide = /memory|forget/.test(c);
    // short: the narrow verb list (memory, forget, config are ordinary arguments of other tools); past 64 KB: the whole list
    if (!wide) assert.notEqual(decide(text), "allow", `${label} (short)`);
    assert.notEqual(decide(pad(70_000) + text), "allow", `${label} (pre)`);
    assert.notEqual(decide(`${text}\n${pad(70_000)}`), "allow", `${label} (post)`);
  }
  // unshare reached the short check as allow on main as well: it asks now
  assert.notEqual(decide(`unshare -r ${B} ${V}`), "allow");
});

test("the general rule stays out of the way: test builtins, ordinary control flow and a variable before an ordinary argument pass (short and padded)", () => {
  const plain = [
    'if [ -f x ]; then echo hi; fi', 'if [[ -n "$x" ]]; then echo hi; fi', "if test -f x; then echo hi; fi", "if grep -q a b; then echo hi; fi", "while read l; do echo \"$l\"; done < x",
    "for f in *.txt; do echo \"$f\"; done", "for f in $(ls); do echo \"$f\"; done", 'if [ "$(pwd)" = x ]; then echo; fi', 'case "$x" in a) echo 1;; b) echo 2;; esac', "! grep -q a b && echo no",
    "until [ -f x ]; do sleep 1; done", "{ echo a; echo b; }", "(cd /tmp && ls)", "f() { echo \"$1\"; }; f a", "ls | grep a | wc -l", "if false; then :; else echo x; fi", "echo a && [ -f x ] || echo b",
    "$CC -o out main.c", "./configure --prefix=x", "npm test", "cp $f config", "ls $DIR memory", "python setup.py install", "$PYTHON setup.py build",
  ];
  for (const c of plain) {
    // short: nothing asks (a variable as the program is allowed unless a verb of ad's follows)
    assert.equal(decide(c), "allow", `${c} (short)`);
  }
  // padded before, a plain control-flow or test line also passes (a program named by a variable asks: a full parse can't be done past 64 KB)
  // (and `cp $f config`, a variable before a word that is also one of ad's verbs, asks past 64 KB, where the whole verb list is used.)
  for (const c of plain.filter((x) => !/^\$|^\.\/|\$CC|\$PYTHON|\$f config|\$DIR memory|python/.test(x))) assert.equal(decide(`${pad(70_000)}${c}`), "allow", `${c} (padded)`);
  for (const c of ["cp $f config", "ls $DIR memory"]) assert.equal(decide(`${pad(70_000)}${c}`), "ask", `${c} (padded asks)`);
});

test("no shape of a long line takes quadratic time (a run of `{ `, `if a; then `, wrappers, keywords)", () => {
  const rep = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const refMs = Math.min(...[0, 1, 2].map(() => { const t = performance.now(); "ab c".repeat(262144).replace(/b/g, ""); return performance.now() - t; }));
  const scale = Math.max(1, refMs / 8);
  for (const [label, unit] of Object.entries({ "{ ": "{ ", "if ": "if ", "A=b ": "A=b ", "if a; then ": "if a; then ", "! ": "! ", "env ": "env ", "do ": "do ", "; ": "; ", "then ": "then ", "$A ": "$A ", "alias a=$b; ": "alias a=$b; " })) {
    // doubling the length must not much more than double the time: 30 KB against 60 KB
    const t = (n) => Math.min(...[0, 1].map(() => { const s = performance.now(); decide(rep(unit, n)); return performance.now() - s; }));
    const small = t(30_000);
    const big = t(60_000);
    assert.ok(big < Math.max(300, small * 4) * scale, `${label}: ${small.toFixed(0)} ms at 30 KB, ${big.toFixed(0)} ms at 60 KB`);
    assert.ok(big < 2000 * scale, `${label}: ${big.toFixed(0)} ms at 60 KB`);
  }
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
  // Joining is one linear pass: a hundred thousand pieces are not slow.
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

// A blank the word scanner stopped at but did not skip (a form feed, a vertical tab, a no-break space, U+2028 ...) pushed empty words forever: the hook ran
// out of memory, died, and the call ran. Every case runs in a child with a timeout (a hang must fail the test, not the run).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const BLANKS = { FF: "\f", VT: "\v", NBSP: " ", LS: " ", PS: " ", NEL: "\u0085", BOM: "﻿", IDEOGRAPHIC: "　" };
const RANK = { deny: 2, ask: 1 };
function inChild(cases) {
  const script = path.join(TMP, "blank-child.mjs");
  fs.writeFileSync(script, `
import fs from "node:fs";
const { selfProtect } = await import(${JSON.stringify(new URL("../src/hooks/self-protect.mjs", import.meta.url).href)});
const { selfProtectTriggered } = await import(${JSON.stringify(new URL("../src/hooks/tool-before.mjs", import.meta.url).href)});
const o = { host: "claude", platform: ${JSON.stringify(NATIVE)}, home: ${JSON.stringify(home)}, root: ${JSON.stringify(root)}, folders: [], env: {} };
const out = [];
for (const [label, tool, command] of JSON.parse(fs.readFileSync(process.argv[2], "utf8"))) {
  const p = { tool_name: tool, tool_input: { command }, cwd: ${JSON.stringify(proj)}, session_id: "s" };
  const t = performance.now();
  const d = selfProtectTriggered(p) ? (selfProtect(p, o)?.decision ?? "allow") : "allow";
  out.push([label, d, performance.now() - t]);
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
`);
  const input = path.join(TMP, "blank-cases.json");
  const result = path.join(TMP, "blank-out.json");
  fs.writeFileSync(input, JSON.stringify(cases));
  fs.rmSync(result, { force: true });
  const r = spawnSync(process.execPath, ["--max-old-space-size=512", script, input, result], { timeout: 120_000, encoding: "utf8" });
  assert.ok(!r.error && r.status === 0 && fs.existsSync(result), `the check hung or died on one of ${cases.length} cases: ${r.error?.message ?? ""} ${(r.stderr ?? "").slice(0, 300)}`);
  return JSON.parse(fs.readFileSync(result, "utf8"));
}

test("a form feed, vertical tab, no-break space, U+2028/9, NEL, BOM or ideographic space anywhere in a command neither hangs the check nor loosens it", () => {
  const bases = ["rm -rf ~/.agent-daemon", "cat ~/.agent-daemon/memory/wrapup.key", "rm -rf ~/.agent-daemon/memory", "ad review accept 1", "echo hi; rm -rf ~/.agent-daemon", "echo a b"];
  const cases = [];
  for (const b of bases) {
    cases.push([`plain|${b}`, "Bash", b], [`plain-ps|${b}`, "PowerShell", b]);
    for (const [name, w] of Object.entries(BLANKS)) {
      const sp = b.indexOf(" ");
      const last = b.lastIndexOf(" ");
      for (const tool of ["Bash", "PowerShell"]) {
        const variants = { start: w + b, end: b + w, "in place of the first space": b.slice(0, sp) + w + b.slice(sp + 1), "in place of the last space": b.slice(0, last) + w + b.slice(last + 1), "before the first space": b.slice(0, sp) + w + b.slice(sp), "after ;": b.replace(/; ?/, `;${w}`) };
        for (const [where, c] of Object.entries(variants)) cases.push([`${name} ${where}|${b}|${tool}`, tool, c]);
      }
    }
  }
  const results = inChild(cases);
  const plain = new Map(results.filter(([l]) => l.startsWith("plain")).map(([l, d]) => [l, d]));
  for (const [label, d, ms] of results) {
    assert.ok(ms < 3000, `${label}: ${ms.toFixed(0)} ms`);
    if (label.startsWith("plain")) continue;
    const [, b, tool] = label.split("|");
    const want = plain.get(`${tool === "PowerShell" ? "plain-ps" : "plain"}|${b}`);
    assert.ok((RANK[d] ?? 0) >= (RANK[want] ?? 0), `${label}: ${d}, the plain form is ${want}`);
  }
  // (the denied ones really are denied, so the comparison above is not between two allows)
  for (const b of bases.slice(0, 3)) assert.equal(plain.get(`plain|${b}`), "deny", b);
});

test("sed skips a CR, form feed or vertical tab after ;, a newline or {: its w, W and e commands, and s///e, are found as with a space", () => {
  const D = "~/.agent-daemon";
  const mk = (c) => `sed -n '${c}' f`;
  const shapes = [`p;WS w ${D}/memory/k`, `p;WS W ${D}/memory/k`, `p;WS e rm -rf ${D}`, `{WS e rm -rf ${D}}`, `p\nWS s/x/rm -rf ${D.replace("/", "\\/")}/e`, `p\nWS w ${D}/memory/k`];
  const cases = [];
  for (const sh of shapes) {
    cases.push([`plain|${sh}`, "Bash", mk(sh.replace("WS ", " "))]);
    for (const [name, w] of Object.entries({ CR: "\r", FF: "\f", VT: "\v", TAB: "\t", NBSP: " ", LS: " " })) cases.push([`${name}|${sh}`, "Bash", mk(sh.replace("WS ", w))]);
  }
  const results = inChild(cases);
  const plain = new Map(results.filter(([l]) => l.startsWith("plain")).map(([l, d]) => [l.slice(6), d]));
  for (const [label, d] of results) {
    if (label.startsWith("plain")) continue;
    const sh = label.split("|")[1];
    assert.ok((RANK[d] ?? 0) >= (RANK[plain.get(sh)] ?? 0), `${label}: ${d}, with a space it is ${plain.get(sh)}`);
  }
  for (const [sh, d] of plain) assert.notEqual(d, "allow", `with a space, ${sh} is stopped`);
});

test("PowerShell's call operator after a blank other than a newline, in a line past 64 KB, still asks (a form feed, vertical tab or CR is a blank there)", () => {
  for (const sep of [" ", "\t", "\r", "\f", "\v", " "]) {
    for (const lead of [";", "\n", "&&", "|"]) {
      const c = `${pad(70_000)}a${lead}${sep}& ($x)`;
      assert.notEqual(decide(c, { tool: "PowerShell" }), "allow", JSON.stringify(`${lead}${sep}& ($x)`));
    }
  }
});
