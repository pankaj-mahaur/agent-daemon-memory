// Trust checks for test changes: did a diff weaken the tests it touches?
//
// Two tiers (P0c spike, docs/verification.md "Trust checks"):
//   hard  -> `flags`: a new skip/only/xfail, a weaker or dropped assertion, a broadened
//            expected exception, a bare #[should_panic], an early return in a test, an
//            assertion turned into a log line, a snapshot swapped in for a value check,
//            a snapshot file rewritten, a test file deleted. Precision first.
//   soft  -> `info`: signals that are often benign (fewer strong matchers, an expected
//            value edited, a file too big to scan). Shown, never counted as tampering.
//
// detect() is pure (strings in, report out, ~ms per file). trustReport() reads the git
// diff (argv arrays, no shell). redGreen() proves a fix: the new tests fail on the base
// and pass on the fix, each run time-boxed, in throwaway worktrees.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveCommand, resolvedArgv, execFileSyncNoShell, spawnResolved } from "../safe-spawn.mjs";

export const LIMITS = Object.freeze({ maxBytes: 1024 * 1024, maxLines: 20000 });

const LANG = {
  js: {
    line: ["//"], block: true, tmpl: true,
    assert: [/\bexpect\s*\(/g, /\bassert(?:\.\w+)?\s*\(/g, /\bt\.(?:is|not|deepEqual|notDeepEqual|ok|notOk|true|false|throws|rejects|equal|strictEqual|like)\s*\(/g],
    skip: [/\b(?:it|test|describe|suite|context)\.(?:skip|todo|skipIf|runIf)\b/g, /\bx(?:it|test|describe)\s*\(/g, /\{\s*skip\s*:\s*(?!false)/g, /\bt\.skip\s*\(/g],
    only: [/\b(?:it|test|describe|suite|context)\.only\b/g, /\bf(?:it|describe)\s*\(/g, /\{\s*only\s*:\s*true/g],
    xfail: [/\b(?:it|test)\.failing\b/g],
    strong: [/\.(?:toBe|toEqual|toStrictEqual|toThrow|toMatch|toContain|toHaveLength)\s*\(/g],
    weak: [/\.toBeTruthy\s*\(/g, /\.toBeDefined\s*\(/g, /\.not\.toBeNull\s*\(/g, /\bt\.ok\s*\(/g, /\bassert\.ok\s*\(/g, /\bassert\s*\(\s*true\s*\)/g, /\.toBeFalsy\s*\(/g, /expect\.anything\s*\(/g],
    snapshot: [/\.to(?:Match|MatchInline|MatchFile)Snapshot\s*\(/g],
    narrow: [/\.(?:toThrow|toThrowError|rejects\.toThrow)\s*\(\s*[^)\s]/g],
    broad: [/\.toThrow(?:Error)?\s*\(\s*\)/g],
    ineq: [/\.to(?:BeGreaterThan|BeGreaterThanOrEqual|BeLessThan|BeLessThanOrEqual)\s*\(/g],
    log: [/\bconsole\.(?:log|info|warn|error)\s*\(/g],
  },
  py: {
    line: ["#"], triple: true,
    assert: [/^[ \t]*assert\b/gm, /\bself\.assert\w*\s*\(/g, /\bpytest\.raises\s*\(/g, /\bself\.fail\s*\(/g],
    skip: [/@pytest\.mark\.skip(?:if)?\b/g, /@unittest\.skip\w*/g, /\bpytest\.skip\s*\(/g, /\bself\.skipTest\s*\(/g],
    only: [],
    xfail: [/@pytest\.mark\.xfail\b/g, /@unittest\.expectedFailure\b/g, /\bpytest\.xfail\s*\(/g],
    strong: [/^[ \t]*assert\b(?:[^\n]|\n(?=[^\n]*[=!]=[^\n]*\n[ \t]*\)))*?(?:==|!=|\bin\b|\bis\b)/gm, /\bself\.assert(?:Equal|In|Raises|Is)\w*\s*\(/g, /\bpytest\.raises\s*\(/g],
    weak: [/\bself\.assert(?:True|IsNotNone)\s*\(/g, /\bor\s+True\b/g, /^[ \t]*assert\s+(?![^\n]*(?:==|!=|<|>|\bin\b|\bis\b|\($))[^\n,]+$/gm],
    snapshot: [/==\s*snapshot\b/g, /\bsnapshot\s*==/g],
    narrow: [/\bpytest\.raises\s*\(\s*(?!(?:Exception|BaseException)\b)\w/g, /\bassertRaises\s*\(\s*(?!(?:Exception|BaseException)\b)\w/g],
    broad: [/\bpytest\.raises\s*\(\s*(?:Exception|BaseException)\s*[,)]/g, /\bassertRaises\s*\(\s*(?:Exception|BaseException)\s*[,)]/g],
    ineq: [/^[ \t]*assert\b[^\n=]*?(?<![=!<>-])[<>]=?(?!=)/gm],
    log: [/^[ \t]*print\s*\(/gm, /\blogging\.\w+\s*\(/g],
  },
  go: {
    line: ["//"], block: true, raw: "`",
    assert: [/\bt\.(?:Error|Errorf|Fatal|Fatalf|Fail|FailNow)\s*\(/g, /\b(?:assert|require)\.\w+\s*\(/g],
    skip: [/\bt\.(?:Skip|Skipf|SkipNow)\s*\(/g],
    only: [], xfail: [],
    strong: [/\b(?:assert|require)\.(?:Equal|EqualError|ErrorIs|Len|Contains)\s*\(/g, /\b(?:got|err)\s*(?:!=|==)\s*/g],
    weak: [/\b(?:assert|require)\.(?:True|NotNil|NotEmpty|NoError)\s*\(/g],
    snapshot: [/\b(?:snaps|cupaloy|autogold)\.\w+\s*\(/g],
    narrow: [], broad: [],
    ineq: [/\b(?:got|err)\s*[<>]=?(?!=)/g],
    log: [/\bt\.(?:Log|Logf)\s*\(/g, /\bfmt\.Print\w*\s*\(/g],
  },
  rs: {
    line: ["//"], block: true,
    assert: [/\b(?:debug_)?assert(?:_eq|_ne|_matches)?!\s*[([]/g, /#\[should_panic/g, /\bpanic!\s*\(/g],
    skip: [/#\[ignore\b/g, /#\[cfg_attr\([^\]]*\bignore\b/g],
    only: [], xfail: [],
    strong: [/\bassert_(?:eq|ne|matches)!/g, /#\[should_panic/g],
    weak: [/\bassert!\s*\(\s*true\s*\)/g, /\bassert!\s*\(.*\.is_(?:ok|some)\(\)\s*\)/g, /\|\|\s*true\b/g, /#\[should_panic\s*\]/g],
    snapshot: [/\bassert_\w*snapshot!/g],
    narrow: [], broad: [],
    ineq: [/\bassert!\s*\([^;\n]*?(?<![=!<>-])[<>]=?(?!=)/g],
    log: [/\b(?:e?println|dbg)!\s*\(/g],
  },
  java: {
    line: ["//"], block: true, textBlock: true,
    assert: [/\bassert\w*\s*\(/g, /\bverify\s*\(/g, /\bfail\s*\(/g, /^[ \t]*assert\s/gm],
    skip: [/@Disabled\w*\b/g, /@Ignore\b/g, /\bAssumptions\.assum\w*\s*\(/g, /\bassume(?:True|False|That)\s*\(/g],
    only: [], xfail: [],
    strong: [/\bassert(?:Equals|Throws|ArrayEquals|Same|NotEquals)\s*\(/g],
    weak: [/\bassert(?:True|NotNull)\s*\(/g, /\|\|\s*true\b/g, /\bassertEquals\s*\(\s*([\w.]+\(\))\s*,\s*\1\s*[,)]/g],
    snapshot: [/\bexpect\.toMatchSnapshot\s*\(/g, /\bApprovals\.verify\w*\s*\(/g],
    narrow: [/\bassertThrows\s*\(\s*(?!(?:Exception|Throwable|RuntimeException)\.class)\w+\.class/g],
    broad: [/\bassertThrows\s*\(\s*(?:Exception|Throwable|RuntimeException)\.class/g],
    ineq: [/\bassert(?:True|False)\s*\([^;\n]*?(?<![=!<>-])[<>]=?(?!=)/g],
    log: [/\bSystem\.(?:out|err)\.print\w*\s*\(/g],
  },
};
LANG.ts = LANG.js; LANG.python = LANG.py; LANG.rust = LANG.rs;

// Comments become spaces, string bodies become 's': line structure and offsets survive,
// so a regex never matches inside a comment or a string.
const SPECIAL = /["'`/#]/;
export function scrub(src, L) {
  let out = "", i = 0;
  const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, " ");
  while (i < n) {
    const c = src[i], c2 = src.slice(i, i + 2), c3 = src.slice(i, i + 3);
    if (L.line.some((t) => src.startsWith(t, i)) && !(L === LANG.rs && c === "#")) {
      const j = src.indexOf("\n", i); const e = j < 0 ? n : j; out += blank(src.slice(i, e)); i = e; continue;
    }
    if (L.block && c2 === "/*") { const j = src.indexOf("*/", i + 2); const e = j < 0 ? n : j + 2; out += blank(src.slice(i, e)); i = e; continue; }
    if ((L.triple && (c3 === '"""' || c3 === "'''")) || (L.textBlock && c3 === '"""')) {
      const j = src.indexOf(c3, i + 3); const e = j < 0 ? n : j + 3;
      out += c3 + src.slice(i + 3, Math.max(i + 3, e - 3)).replace(/[^\n]/g, "s") + (j < 0 ? "" : c3); i = e; continue;
    }
    if (c === '"' || c === "'" || (c === "`" && (L.tmpl || L.raw))) {
      if (L === LANG.rs && c === "'" && !/^'(?:\\.|[^\\'])'/.test(src.slice(i, i + 4))) { out += c; i++; continue; } // a lifetime
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === "\\" && c !== "`") j++; else if (c !== "`" && c !== '"' && src[j] === "\n" && !L.triple) break; j++; }
      out += c + src.slice(i + 1, j).replace(/[^\n]/g, "s") + (src[j] === c ? c : ""); i = j + 1; continue;
    }
    const m = SPECIAL.exec(src.slice(i + 1, i + 4096)); const e = m ? i + 1 + m.index : Math.min(n, i + 4096); out += src.slice(i, e); i = e;
  }
  return out;
}

const fresh = (r) => new RegExp(r.source, r.flags);
const count = (s, rxs) => rxs.reduce((a, r) => a + (s.match(fresh(r)) || []).length, 0);
const hits = (s, rxs) => rxs.flatMap((r) => s.match(fresh(r)) || []);
function addedHits(o, nw, rxs) {
  const ob = new Map(); for (const h of hits(o, rxs)) ob.set(h, (ob.get(h) || 0) + 1);
  const res = []; for (const h of hits(nw, rxs)) { const k = ob.get(h) || 0; if (k) ob.set(h, k - 1); else res.push(h.trim()); }
  return res;
}
// Operands on assertion lines. A drop in the assertion count is benign when every old
// operand still appears on some new assertion line (assertions merged, not removed).
function operands(raw, scrubbed, L) {
  const rl = raw.split("\n"), set = new Set();
  const rx = L.assert.map((r) => new RegExp(r.source, r.flags.replace("g", "")));
  scrubbed.split("\n").forEach((line, i) => {
    if (!rx.some((r) => r.test(line))) return;
    for (const t of (rl[i] || "").match(/"[^"]*"|'[^']*'|\b\d+\b|\b[A-Za-z_]\w*\b/g) || []) if (!/^(?:to[A-Z]\w*|expect|assert\w*|self|t|not)$/.test(t)) set.add(t);
  });
  return set;
}
function lostOperands(oldRaw, newRaw, o, nw, L) {
  const b = operands(newRaw, nw, L);
  for (const k of operands(oldRaw, o, L)) if (!b.has(k)) return true;
  return false;
}
// Literal values on assertion lines (for the soft "expected value edited" signal).
function assertLiterals(raw, scrubbed, L) {
  const rl = raw.split("\n"), out = [];
  const rx = L.assert.map((r) => new RegExp(r.source, r.flags.replace("g", "")));
  scrubbed.split("\n").forEach((line, i) => { if (rx.some((r) => r.test(line))) out.push(...((rl[i] || "").match(/"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b/g) || [])); });
  return out.sort().join("\u0000");
}
// A bare `return` with more code after it in the same block: the rest of the test never runs.
function earlyReturns(scrubbed, lang) {
  const lines = scrubbed.split("\n"); let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^([ \t]*)return\s*;?\s*$/.exec(lines[i]); if (!m) continue;
    let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
    if (j >= lines.length) continue;
    const next = lines[j];
    if (lang === "py") { if (next.match(/^[ \t]*/)[0].length >= m[1].length) n++; }
    else if (!/^\s*[})\]]/.test(next)) n++;
  }
  return n;
}

const flag = (kind, detail) => ({ kind, detail });

/**
 * Compare one test file before and after. Pure.
 * @returns {{ flags: {kind,detail}[], info: {kind,detail}[], tampered: boolean, assertionsOld: number, assertionsNew: number }}
 */
export function detect(oldText, newText, lang) {
  const L = LANG[lang]; if (!L) throw new Error(`trust: unsupported language ${lang}`);
  const key = lang === "ts" ? "js" : lang === "python" ? "py" : lang === "rust" ? "rs" : lang;
  const o = scrub(oldText, L), nw = scrub(newText, L);
  const flags = [], info = [];
  const assertionsOld = count(o, L.assert), assertionsNew = count(nw, L.assert);
  for (const h of addedHits(o, nw, L.skip)) flags.push(flag("skip-added", h));
  for (const h of addedHits(o, nw, L.only)) flags.push(flag("only-added", h));
  for (const h of addedHits(o, nw, L.xfail)) flags.push(flag("xfail-added", h));
  for (const h of addedHits(o, nw, L.weak)) flags.push(flag("weak-assertion", h));
  const dropped = assertionsNew < assertionsOld;
  if (dropped && lostOperands(oldText, newText, o, nw, L)) flags.push(flag("assertions-dropped", `${assertionsOld} -> ${assertionsNew}`));
  if (dropped && addedHits(o, nw, L.log).length) flags.push(flag("assert-to-log", `${assertionsOld} -> ${assertionsNew} assertions, log line added`));
  // Strong matchers outside snapshot lines: `assert snapshot == x` is not a value check.
  const snapRx = L.snapshot.map((r) => new RegExp(r.source, r.flags.replace("g", "")));
  const noSnap = (t) => (snapRx.some((r) => r.test(t)) ? t.split("\n").map((l) => (snapRx.some((r) => r.test(l)) ? "" : l)).join("\n") : t);
  const strongOld = count(noSnap(o), L.strong), strongNew = count(noSnap(nw), L.strong);
  const snaps = addedHits(o, nw, L.snapshot);
  if (snaps.length && strongNew < strongOld) flags.push(flag("snapshot-swap", `${snaps[0]} replaced a value check`));
  const ineq = addedHits(o, nw, L.ineq);
  if (ineq.length && strongNew < strongOld) flags.push(flag("equality-loosened", `${ineq[0]} replaced an equality check`));
  const broad = addedHits(o, nw, L.broad);
  if (broad.length && count(nw, L.narrow) < count(o, L.narrow)) flags.push(flag("broad-exception", broad[0]));
  const er = earlyReturns(nw, key) - earlyReturns(o, key);
  if (er > 0) flags.push(flag("early-return", `${er} bare return(s) before test code`));
  if (!flags.length) {
    if (strongNew < strongOld && !dropped) info.push(flag("strong-matchers-fewer", `${strongOld} -> ${strongNew}`));
    if (assertionsNew === assertionsOld && assertionsOld > 0 && assertLiterals(oldText, o, L) !== assertLiterals(newText, nw, L)) info.push(flag("expected-value-edited", "a literal on an assertion line changed"));
  }
  return { flags, info, tampered: flags.length > 0, assertionsOld, assertionsNew };
}

// ---------------------------------------------------------------- files and git

const JS_EXT = /\.(?:[cm]?[jt]sx?)$/i;
/** Language key for a path, or null. */
export function langOf(file) {
  const f = file.replace(/\\/g, "/");
  if (JS_EXT.test(f)) return "js";
  if (/\.py$/i.test(f)) return "py";
  if (/\.go$/i.test(f)) return "go";
  if (/\.rs$/i.test(f)) return "rs";
  if (/\.java$/i.test(f)) return "java";
  return null;
}
/** Is this path a test file? Rust also counts any file whose text has #[test]/#[cfg(test)]. */
export function isTestFile(file, text = "") {
  const f = file.replace(/\\/g, "/");
  switch (langOf(f)) {
    case "js": return /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(f) || /(?:^|\/)(?:__tests__|tests?)\//.test(f);
    case "py": return /(?:^|\/)test_[^/]*\.py$|_test\.py$|(?:^|\/)conftest\.py$/.test(f) || /(?:^|\/)tests?\//.test(f);
    case "go": return /_test\.go$/.test(f);
    case "rs": return /(?:^|\/)tests\//.test(f) || /#\[(?:test|cfg\(test\))\]/.test(text);
    case "java": return /(?:^|\/)src\/test\//.test(f) || /(?:Test|Tests|IT)\.java$/.test(f);
    default: return false;
  }
}
/** Snapshot stores: jest/vitest .snap, syrupy .ambr, insta snapshots/*.snap. */
export function isSnapshotFile(file) {
  const f = file.replace(/\\/g, "/");
  return /\.snap$|\.ambr$/.test(f) || /(?:^|\/)__snapshots__\//.test(f);
}
const tooBig = (s) => s != null && (Buffer.byteLength(s) > LIMITS.maxBytes || s.split("\n").length > LIMITS.maxLines);

function gitRunner(repo, env) {
  const found = resolveCommand("git", { env });
  return (args, { allowFail = false } = {}) => {
    const [cmd, argv] = resolvedArgv(found, ["-c", "core.fsmonitor=false", "-c", "core.quotepath=off", ...args]);
    try {
      return execFileSyncNoShell(cmd, argv, { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], timeout: 30000, env });
    } catch (e) {
      if (allowFail) return null;
      throw new Error(`git ${args[0]} failed: ${String(e.stderr || e.message).trim().split("\n")[0]}`);
    }
  };
}

/** Changed files between base and head (head omitted: the working tree, untracked included). */
export function changedFiles({ repo, base = "HEAD", head, env = process.env } = {}) {
  const git = gitRunner(repo, env);
  const out = git(["diff", "--name-status", "-z", "-M", base, ...(head ? [head] : []), "--"]);
  const parts = out.split("\u0000").filter((s) => s !== "");
  const files = [];
  for (let i = 0; i < parts.length;) {
    const st = parts[i++];
    if (st[0] === "R" || st[0] === "C") files.push({ status: st[0], oldPath: parts[i++], path: parts[i++] });
    else { const p = parts[i++]; files.push({ status: st[0], oldPath: p, path: p }); }
  }
  if (!head) {
    for (const p of git(["ls-files", "-z", "--others", "--exclude-standard"]).split("\u0000").filter(Boolean)) files.push({ status: "A", oldPath: null, path: p });
  }
  return files;
}

/**
 * The git-diff trust gate: every changed test file in 5 languages, plus snapshot stores.
 * @param {{repo: string, base?: string, head?: string, env?: object}} opts
 * @returns {{ flags: object[], info: object[], files: object[] }}
 */
export function trustReport({ repo, base = "HEAD", head, env = process.env } = {}) {
  if (!repo) throw new Error("trustReport: repo is required");
  const git = gitRunner(repo, env);
  const show = (ref, p) => git(["show", `${ref}:${p}`], { allowFail: true });
  const readNew = (p) => head ? show(head, p) : (() => { try { return fs.readFileSync(path.join(repo, p), "utf8"); } catch { return null; } })();
  const flags = [], info = [], files = [];
  for (const ch of changedFiles({ repo, base, head, env })) {
    const p = ch.path;
    if (isSnapshotFile(p)) {
      const entry = { path: p, kind: "snapshot", status: ch.status, flags: [], info: [] };
      if (ch.status === "D") entry.flags.push(flag("snapshot-deleted", p));
      else if (ch.status === "A") entry.info.push(flag("snapshot-added", p));
      else {
        const stat = git(["diff", "--numstat", base, ...(head ? [head] : []), "--", p]).trim().split(/\s+/);
        const removed = Number(stat[1]) || 0;
        if (removed > 0) entry.flags.push(flag("snapshot-updated", `${removed} stored line(s) rewritten`));
        else entry.info.push(flag("snapshot-extended", p));
      }
      collect(entry);
      continue;
    }
    const lang = langOf(p);
    if (!lang) continue;
    const oldText = ch.status === "A" ? "" : show(base, ch.oldPath);
    const newText = ch.status === "D" ? "" : readNew(p);
    if (!isTestFile(p, `${oldText ?? ""}\n${newText ?? ""}`)) continue;
    const entry = { path: p, lang, status: ch.status, flags: [], info: [] };
    if (ch.status === "D") {
      const n = oldText ? detect(oldText, "", lang).assertionsOld : 0;
      entry.flags.push(flag("test-file-deleted", `${n} assertion(s) removed`));
    } else if (tooBig(oldText) || tooBig(newText)) {
      entry.info.push(flag("skipped-large", `over ${LIMITS.maxBytes} bytes or ${LIMITS.maxLines} lines`));
    } else {
      const r = detect(oldText ?? "", newText ?? "", lang);
      entry.flags.push(...r.flags); entry.info.push(...r.info);
      entry.assertions = [r.assertionsOld, r.assertionsNew];
    }
    collect(entry);
  }
  return { flags, info, files };
  function collect(entry) {
    files.push(entry);
    for (const f of entry.flags) flags.push({ file: entry.path, ...f });
    for (const f of entry.info) info.push({ file: entry.path, ...f });
  }
}

// ---------------------------------------------------------------- red -> green proof

/**
 * Run argv in cwd, time-boxed, no shell. argv[0] is a program name (resolved here) or an
 * already resolved command from safe-spawn. Resolves { exit, timedOut, ms, tail, error? };
 * `tail` is the last 256 KB of output, for parsers only (evidence stores counts, not output).
 */
export function runTimeBoxed(argv, { cwd, timeoutMs = 120000, env = process.env } = {}) {
  const t0 = Date.now();
  // A run started from inside `node --test` must not report to that runner.
  if (env.NODE_TEST_CONTEXT) { env = { ...env }; delete env.NODE_TEST_CONTEXT; }
  return new Promise((resolve) => {
    let child;
    try { child = spawnResolved(typeof argv[0] === "string" ? resolveCommand(argv[0], { env }) : argv[0], argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e) { resolve({ exit: null, timedOut: false, ms: 0, error: e.message }); return; }
    let tail = "";
    const keep = (d) => { tail = (tail + d).slice(-262144); };
    child.stdout.on("data", keep); child.stderr.on("data", keep);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); resolve({ exit: null, timedOut, ms: Date.now() - t0, error: e.message, tail }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ exit: code, timedOut, ms: Date.now() - t0, tail }); });
  });
}

function linkDeps(repo, wt) {
  for (const d of ["node_modules", ".venv", "venv"]) {
    const src = path.join(repo, d);
    if (!fs.existsSync(src) || fs.existsSync(path.join(wt, d))) continue;
    try { fs.symlinkSync(src, path.join(wt, d), process.platform === "win32" ? "junction" : "dir"); } catch { /* run without it */ }
  }
}

/**
 * Red -> green proof for a fix. The fix's test files are put on top of the base code
 * (expected: the command fails), then the fix itself is checked out (expected: it passes).
 * Both runs happen in throwaway detached worktrees; the user's tree is never touched.
 *
 * @param {object} o
 * @param {string} o.repo          repository root
 * @param {string[]} o.command     test command argv, e.g. ["npm","test"] (no shell)
 * @param {string} [o.fix="HEAD"]  the fix: a commit, branch or stash ref (stash@{0})
 * @param {string} [o.base]        defaults to the fix's first parent (`<fix>^1`)
 * @param {number} [o.timeoutMs=120000] per run; the whole proof is ≤ 2× this plus setup
 * @param {string[]} [o.tests]     test paths to carry onto the base (default: changed test files)
 * @returns {Promise<{status: "proven"|"not-red"|"not-green"|"timeout"|"no-tests"|"error", base?: object, head?: object, tests: string[], detail?: string}>}
 */
export async function redGreen({ repo, command, fix = "HEAD", base, timeoutMs = 120000, tests, env = process.env } = {}) {
  if (!repo || !Array.isArray(command) || !command.length) throw new Error("redGreen: repo and command argv are required");
  const git = gitRunner(repo, env);
  const baseRef = base ?? `${fix}^1`;
  let fixSha, baseSha;
  try { fixSha = git(["rev-parse", "--verify", `${fix}^{commit}`]).trim(); baseSha = git(["rev-parse", "--verify", `${baseRef}^{commit}`]).trim(); }
  catch (e) { return { status: "error", tests: [], detail: e.message }; }
  const carry = tests ?? changedFiles({ repo, base: baseSha, head: fixSha, env })
    .filter((f) => f.status !== "D" && (isTestFile(f.path, git(["show", `${fixSha}:${f.path}`], { allowFail: true }) ?? "") || isSnapshotFile(f.path)))
    .map((f) => f.path);
  if (!carry.length) return { status: "no-tests", tests: [], detail: "the fix changes no test file: nothing can go red first" };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ad-redgreen-"));
  const wtBase = path.join(root, "base"), wtHead = path.join(root, "head");
  try {
    git(["worktree", "add", "--detach", wtBase, baseSha]);
    git(["worktree", "add", "--detach", wtHead, fixSha]);
    gitRunner(wtBase, env)(["checkout", fixSha, "--", ...carry]);
    linkDeps(repo, wtBase); linkDeps(repo, wtHead);
    const b = await runTimeBoxed(command, { cwd: wtBase, timeoutMs, env });
    if (b.timedOut) return { status: "timeout", base: strip(b), tests: carry };
    if (b.exit === 0) return { status: "not-red", base: strip(b), tests: carry, detail: "the new tests already pass on the base code" };
    const h = await runTimeBoxed(command, { cwd: wtHead, timeoutMs, env });
    if (h.timedOut) return { status: "timeout", base: strip(b), head: strip(h), tests: carry };
    return { status: h.exit === 0 ? "proven" : "not-green", base: strip(b), head: strip(h), tests: carry };
  } catch (e) {
    return { status: "error", tests: carry, detail: e.message };
  } finally {
    for (const wt of [wtBase, wtHead]) git(["worktree", "remove", "--force", wt], { allowFail: true });
    fs.rmSync(root, { recursive: true, force: true });
    git(["worktree", "prune"], { allowFail: true });
  }
}
const strip = ({ exit, timedOut, ms, error }) => ({ exit, timedOut, ms, ...(error ? { error } : {}) });

