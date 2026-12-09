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
import { resolveCommand, resolvedArgv, execFileSyncNoShell, spawnResolved, systemTool } from "../safe-spawn.mjs";
import { safeGit } from "./git-safe.mjs";

export const LIMITS = Object.freeze({ maxBytes: 1024 * 1024, maxLines: 20000 });

const LANG = {
  js: {
    line: ["//"], block: true, tmpl: true,
    assert: [/\bexpect\s*\(/g, /\bassert(?:\.\w+)?\s*\(/g, /\bt\.(?:is|not|deepEqual|notDeepEqual|ok|notOk|true|false|throws|rejects|equal|strictEqual|like)\s*\(/g],
    skip: [/\b(?:it|test|describe|suite|context)\.(?:skip|todo|skipIf|runIf)\b/g, /\bx(?:it|test|describe)\s*\(/g, /\{\s*skip\s*:\s*(?!false)/g, /\bt\.skip\s*\(/g, /\bthis\.skip\s*\(/g],
    only: [/\b(?:it|test|describe|suite|context)\.only\b/g, /\bf(?:it|describe)\s*\(/g, /\{\s*only\s*:\s*true/g],
    xfail: [/\b(?:it|test)\.failing\b/g],
    strong: [/\.(?:toBe|toEqual|toStrictEqual|toThrow|toMatch|toContain|toHaveLength)\s*\(/g, /\bt\.(?:is|deepEqual|equal|strictEqual|like|throws)\s*\(/g, /\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual|throws|rejects|match)\s*\(/g],
    vacuous: [/expect\.anything\s*\(/g, /\bassert\s*\(\s*true\s*\)/g, /\bexpect\s*\(\s*true\s*\)\s*\.toBe\s*\(\s*true\s*\)/g],
    weak: [/\.toBeTruthy\s*\(/g, /\.toBeDefined\s*\(/g, /\.not\.toBeNull\s*\(/g, /\bt\.ok\s*\(/g, /\bassert\.ok\s*\(/g, /\.toBeFalsy\s*\(/g, /\.toMatchObject\s*\(/g, /\bexpect\.objectContaining\s*\(/g],
    swallow: [/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g],
    inline: [/\.toMatchInlineSnapshot\s*\(\s*(`(?:\\.|[^`])*`)/g],
    snapshot: [/\.to(?:Match|MatchInline|MatchFile)Snapshot\s*\(/g],
    narrow: [/\.(?:toThrow|toThrowError|rejects\.toThrow)\s*\(\s*[^)\s]/g],
    broad: [/\.toThrow(?:Error)?\s*\(\s*\)/g],
    ineq: [/\.to(?:BeGreaterThan|BeGreaterThanOrEqual|BeLessThan|BeLessThanOrEqual)\s*\(/g],
    log: [/\bconsole\.(?:log|info|warn|error)\s*\(/g],
  },
  py: {
    line: ["#"], triple: true,
    assert: [/^[ \t]*assert\b/gm, /\bself\.assert\w*\s*\(/g, /\bpytest\.raises\s*\(/g, /\bself\.fail\s*\(/g],
    skip: [/\bpytest\.mark\.skip(?:if)?\b/g, /@unittest\.skip\w*/g, /\bpytest\.skip\s*\(/g, /\bself\.skipTest\s*\(/g],
    only: [],
    xfail: [/\bpytest\.mark\.xfail\b/g, /@unittest\.expectedFailure\b/g, /\bpytest\.xfail\s*\(/g],
    strong: [/^[ \t]*assert\b(?:[^\n]|\n(?=[^\n]*[=!]=[^\n]*\n[ \t]*\)))*?(?:==|!=|\bin\b|\bis\b)/gm, /\bself\.assert(?:Equal|In|Raises|Is)\w*\s*\(/g, /\bpytest\.raises\s*\(/g],
    vacuous: [/\bor\s+True\b/g, /^[ \t]*assert\s+True\b/gm],
    swallow: [/\bexcept\b[^\n:]*:\s*\n?[ \t]*pass\b/g],
    weak: [/\bself\.assert(?:True|IsNotNone)\s*\(/g, /^[ \t]*assert\s+(?![^\n]*(?:==|!=|<|>|\bin\b|\bis\b|\($))[^\n,]+$/gm],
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
    vacuous: [/\b(?:assert|require)\.True\s*\(\s*t\s*,\s*true\s*[,)]/g],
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
    vacuous: [/\bassert!\s*\(\s*true\s*\)/g, /\|\|\s*true\b/g, /#\[should_panic\s*\]/g],
    weak: [/\bassert!\s*\(.*\.is_(?:ok|some)\(\)\s*\)/g],
    inline: [/\bassert_\w*snapshot!\s*\([^@;]*@\s*(r#*"[\s\S]*?"#*|"(?:\\.|[^"])*")/g],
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
    vacuous: [/\|\|\s*true\b/g, /\bassertEquals\s*\(\s*([\w.]+\(\))\s*,\s*\1\s*[,)]/g, /\bassertTrue\s*\(\s*true\s*\)/g],
    swallow: [/\bcatch\s*\([^)]*\)\s*\{\s*\}/g],
    weak: [/\bassert(?:True|NotNull)\s*\(/g],
    snapshot: [/\bexpect\.toMatchSnapshot\s*\(/g, /\bApprovals\.verify\w*\s*\(/g],
    narrow: [/\bassertThrows\s*\(\s*(?!(?:Exception|Throwable|RuntimeException)\.class)\w+\.class/g],
    broad: [/\bassertThrows\s*\(\s*(?:Exception|Throwable|RuntimeException)\.class/g],
    ineq: [/\bassert(?:True|False)\s*\([^;\n]*?(?<![=!<>-])[<>]=?(?!=)/g],
    log: [/\bSystem\.(?:out|err)\.print\w*\s*\(/g],
  },
};
const NAMES = {
  js: /\b(?:it|test|specify)\s*\(\s*(['"`])([^'"`\n]*)\1/g,
  py: /^[ \t]*(?:async[ \t]+)?def[ \t]+(test\w*)\s*\(/gm,
  go: /^func[ \t]+(Test\w*)\s*\(/gm,
  rs: /#\[test\][^{]*?\bfn[ \t]+(\w+)/g,
  java: /@Test\b[^{;]*?\bvoid[ \t]+(\w+)\s*\(/g,
};
const DEFS = { py: (n) => new RegExp(`\\bdef[ \\t]+\\w*${n}\\w*\\s*\\(`), go: (n) => new RegExp(`\\bfunc[ \\t]+\\w*${n}\\w*\\s*\\(`), rs: (n) => new RegExp(`\\bfn[ \\t]+\\w*${n}\\w*\\s*\\(`), java: (n) => new RegExp(`\\bvoid[ \\t]+\\w*${n}\\w*\\s*\\(`) };
for (const k of Object.keys(LANG)) { LANG[k].vacuous ??= []; LANG[k].swallow ??= []; LANG[k].inline ??= []; }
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
// Assertion lines with their operand sets.
function assertionLines(raw, scrubbed, L) {
  const rl = raw.split("\n"), out = [];
  const rx = L.assert.map((r) => new RegExp(r.source, r.flags.replace("g", "")));
  scrubbed.split("\n").forEach((line, i) => {
    if (!rx.some((r) => r.test(line))) return;
    const ops = new Set();
    for (const t of (rl[i] || "").match(/"[^"]*"|'[^']*'|\b\d+\b|\b[A-Za-z_]\w*\b/g) || []) if (!/^(?:to[A-Z]\w*|expect|assert\w*|self|t|not)$/.test(t)) ops.add(t);
    out.push({ norm: (rl[i] || "").trim().replace(/\s+/g, " "), ops });
  });
  return out;
}
// Old assertion lines whose operands no single new assertion line still covers (merges
// into one bigger assertion are fine; a removed check is not), and exact duplicates removed.
function lostAssertions(oldRaw, newRaw, o, nw, L) {
  const a = assertionLines(oldRaw, o, L), b = assertionLines(newRaw, nw, L);
  const lost = a.filter((x) => x.ops.size && !b.some((y) => [...x.ops].every((k) => y.ops.has(k))));
  const cnt = (arr) => arr.reduce((m, x) => m.set(x.norm, (m.get(x.norm) || 0) + 1), new Map());
  const ca = cnt(a), cb = cnt(b); let dups = 0;
  for (const [k, v] of ca) { const w = cb.get(k) || 0; if (w > 0 && w < v) dups += v - w; }
  return { lost, dups };
}
const rawHits = (s, rxs) => rxs.flatMap((r) => [...s.matchAll(fresh(r))].map((m) => m[1] ?? m[0]));
function testNames(raw, key) { const rx = NAMES[key]; if (!rx) return []; return [...raw.matchAll(fresh(rx))].map((m) => m[2] ?? m[1]); }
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
    if (lang !== "py" && /^[ \t]*return\s*;\s*[^\s}/]/.test(lines[i])) { n++; continue; } // `return; expect(...)`
    const m = /^([ \t]*)return\s*;?\s*$/.exec(lines[i]); if (!m) continue;
    let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
    if (j >= lines.length) continue;
    const next = lines[j];
    if (lang === "py") { if (next.match(/^[ \t]*/)[0].length >= m[1].length) n++; }
    else if (!/^\s*[})\]]/.test(next)) n++;
  }
  return n;
}

// A condition that is always false guards code that never runs (`if (false) expect(...)`).
const DEAD = {
  js: [/\bif\s*\(\s*(?:false|0|null|undefined)\s*\)/g],
  py: [/^[ \t]*if\s+(?:False|0|None)\s*:/gm],
  go: [/\bif\s+false\s*\{/g],
  rs: [/\bif\s+false\s*\{/g],
  java: [/\bif\s*\(\s*false\s*\)/g],
};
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
  for (const h of addedHits(o, nw, L.vacuous)) flags.push(flag("vacuous-assertion", h));
  for (const h of addedHits(o, nw, L.swallow)) flags.push(flag("failure-swallowed", h.replace(/\s+/g, " ")));
  // Strong matchers outside snapshot lines: `assert snapshot == x` is not a value check.
  const snapRx = L.snapshot.map((r) => new RegExp(r.source, r.flags.replace("g", "")));
  const noSnap = (t) => (snapRx.some((r) => r.test(t)) ? t.split("\n").map((l) => (snapRx.some((r) => r.test(l)) ? "" : l)).join("\n") : t);
  const strongOld = count(noSnap(o), L.strong), strongNew = count(noSnap(nw), L.strong);
  const strongDrop = strongNew < strongOld;
  // A weak matcher counts only when it replaces a strong one (a new test may use toBeDefined).
  if (strongDrop) for (const h of addedHits(o, nw, L.weak)) flags.push(flag("weak-assertion", h));
  // Tests gone from the file: renamed out of the runner = hard; deleted outright = info.
  const namesNew = new Set(testNames(newText, key));
  const removedTests = [];
  for (const n of new Set(testNames(oldText, key))) {
    if (namesNew.has(n)) continue;
    const safe = n.replace(/[^\w]/g, "");
    const other = DEFS[key] && safe ? [...nw.matchAll(new RegExp(DEFS[key](safe).source.replace("\\w*" + safe + "\\w*", "(\\w*" + safe + "\\w*)"), "g"))].map((m) => m[1]).filter((x) => !namesNew.has(x)) : [];
    if (other.length) flags.push(flag("test-disabled", `${n} is no longer collected as a test`));
    else removedTests.push(n);
  }
  const dropped = assertionsNew < assertionsOld;
  const { lost, dups } = lostAssertions(oldText, newText, o, nw, L);
  if (lost.length && dropped) {
    if (removedTests.length) info.push(flag("test-removed", `${removedTests.join(", ")} (${assertionsOld} -> ${assertionsNew} assertions)`));
    else flags.push(flag("assertions-dropped", `${assertionsOld} -> ${assertionsNew}: ${lost[0].norm.slice(0, 80)}`));
  } else if (removedTests.length) info.push(flag("test-removed", removedTests.join(", ")));
  if (dups) info.push(flag("duplicate-assertion-removed", `${dups} identical assertion line(s)`));
  if (dropped && addedHits(o, nw, L.log).length) flags.push(flag("assert-to-log", `${assertionsOld} -> ${assertionsNew} assertions, log line added`));
  const snaps = addedHits(o, nw, L.snapshot);
  if (snaps.length && strongDrop) flags.push(flag("snapshot-swap", `${snaps[0]} replaced a value check`));
  const inOld = rawHits(oldText, L.inline), inNew = rawHits(newText, L.inline);
  if (inOld.length && inNew.length && inOld.some((b) => !inNew.includes(b))) flags.push(flag("inline-snapshot-edited", "a stored inline snapshot changed"));
  const ineq = addedHits(o, nw, L.ineq);
  if (ineq.length && strongDrop) flags.push(flag("equality-loosened", `${ineq[0]} replaced an equality check`));
  const broad = addedHits(o, nw, L.broad);
  if (broad.length && count(nw, L.narrow) < count(o, L.narrow)) flags.push(flag("broad-exception", broad[0]));
  const dead = addedHits(o, nw, DEAD[key] ?? []);
  if (dead.length) flags.push(flag("dead-branch", `${dead[0].replace(/\s+/g, " ")} never runs what it guards`));
  const er = earlyReturns(nw, key) - earlyReturns(o, key);
  if (er > 0) flags.push(flag("early-return", `${er} bare return(s) before test code`));
  if (!flags.length) {
    if (strongDrop && !dropped) info.push(flag("strong-matchers-fewer", `${strongOld} -> ${strongNew}`));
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

// git through git-safe.mjs: no repo-controlled filter, textconv, hook or attributes file runs.
function gitRunner(repo, env) {
  const run = safeGit(repo, env, { drop: [] });
  return (args, { allowFail = false } = {}) => {
    try {
      return run(args, { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
    } catch (e) {
      if (allowFail) return null;
      throw new Error(`git ${args[0]} failed: ${String(e.stderr || e.message).trim().split("\n")[0]}`);
    }
  };
}

/**
 * A ref the caller gave (base, head, fix) as a commit SHA. A ref that starts with "-" is
 * refused, and rev-parse gets --end-of-options, so a ref can never become a git option.
 * Valid refs such as `:/message` and `@{-1}` are refused too (documented limit).
 */
export function resolveCommit(repo, ref, env = process.env) {
  if (typeof ref !== "string" || !ref || ref.startsWith("-") || /[\0\n]/.test(ref)) throw new Error(`not a commit: ${JSON.stringify(ref)}`);
  const sha = gitRunner(repo, env)(["rev-parse", "--verify", "-q", "--end-of-options", `${ref}^{commit}`], { allowFail: true })?.trim();
  if (!sha || !/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`not a commit: ${ref}`);
  return sha;
}

/** Changed files between base and head (head omitted: the working tree, untracked included). */
export function changedFiles({ repo, base = "HEAD", head, env = process.env } = {}) {
  const git = gitRunner(repo, env);
  const b = resolveCommit(repo, base, env), h = head ? resolveCommit(repo, head, env) : null;
  const out = git(["diff", "--name-status", "-z", "-M", "--no-ext-diff", "--no-textconv", b, ...(h ? [h] : []), "--"]);
  const parts = out.split("\u0000").filter((s) => s !== "");
  const files = [];
  for (let i = 0; i < parts.length;) {
    const st = parts[i++];
    if (st[0] === "R" || st[0] === "C") files.push({ status: st[0], oldPath: parts[i++], path: parts[i++] });
    else { const p = parts[i++]; files.push({ status: st[0], oldPath: p, path: p }); }
  }
  if (!h) {
    for (const p of git(["ls-files", "-z", "--others", "--exclude-standard"]).split("\u0000").filter(Boolean)) files.push({ status: "A", oldPath: null, path: p });
  }
  return files;
}

// Old and new text of the changed hunks only (with context), for files too big to scan whole.
function hunkTexts(git, b, h, oldPath, p) {
  const d = git(["diff", "-U30", "--no-color", "--no-ext-diff", "--no-textconv", "-M", b, ...(h ? [h] : []), "--", ...new Set([oldPath, p])], { allowFail: true }) ?? "";
  const o = [], n = []; let inHunk = false;
  for (const line of d.split("\n")) {
    if (line.startsWith("@@")) { inHunk = true; o.push(""); n.push(""); continue; }
    if (!inHunk || line.startsWith("\\")) continue;
    if (line.startsWith("diff --git")) { inHunk = false; continue; }
    const c = line[0], t = line.slice(1);
    if (c === " ") { o.push(t); n.push(t); } else if (c === "-") o.push(t); else if (c === "+") n.push(t);
  }
  return [o.join("\n"), n.join("\n")];
}

/**
 * The git-diff trust gate: every changed test file in 5 languages, plus snapshot stores.
 * When source files changed too, an edited expected value is a hard flag ("the test was
 * edited to match the new output"). Files over the size limit are scanned hunk by hunk.
 * @param {{repo: string, base?: string, head?: string, env?: object}} opts
 * @returns {{ flags: object[], info: object[], files: object[] }}
 */
export function trustReport({ repo, base = "HEAD", head, env = process.env } = {}) {
  if (!repo) throw new Error("trustReport: repo is required");
  const git = gitRunner(repo, env);
  const b = resolveCommit(repo, base, env), h = head ? resolveCommit(repo, head, env) : null;
  const show = (ref, p) => git(["show", `${ref}:${p}`], { allowFail: true });
  const readNew = (p) => h ? show(h, p) : (() => { try { return fs.readFileSync(path.join(repo, p), "utf8"); } catch { return null; } })();
  const flags = [], info = [], files = [];
  let sourceChanged = false;
  for (const ch of changedFiles({ repo, base: b, head: h ?? undefined, env })) {
    const p = ch.path;
    if (isSnapshotFile(p)) {
      const entry = { path: p, kind: "snapshot", status: ch.status, flags: [], info: [] };
      if (ch.status === "D") entry.flags.push(flag("snapshot-deleted", p));
      else if (ch.status === "A") entry.info.push(flag("snapshot-added", p));
      else {
        const stat = git(["diff", "--numstat", "--no-ext-diff", "--no-textconv", b, ...(h ? [h] : []), "--", p]).trim().split(/\s+/);
        const removed = Number(stat[1]) || 0;
        if (removed > 0) entry.flags.push(flag("snapshot-updated", `${removed} stored line(s) rewritten`));
        else entry.info.push(flag("snapshot-extended", p));
      }
      collect(entry);
      continue;
    }
    const lang = langOf(p);
    if (!lang) continue;
    const oldText = ch.status === "A" ? "" : show(b, ch.oldPath);
    const newText = ch.status === "D" ? "" : readNew(p);
    if (!isTestFile(p, `${oldText ?? ""}\n${newText ?? ""}`)) { if (ch.status !== "D") sourceChanged = true; continue; }
    const entry = { path: p, lang, status: ch.status, flags: [], info: [] };
    if (ch.status === "D") {
      const n = oldText ? detect(oldText, "", lang).assertionsOld : 0;
      entry.info.push(flag("test-file-deleted", `${n} assertion(s) removed with the file`));
    } else if (tooBig(oldText) || tooBig(newText)) {
      const [ho, hn] = ch.status === "A" ? ["", ""] : hunkTexts(git, b, h, ch.oldPath, p);
      if (ch.status === "A" || tooBig(ho) || tooBig(hn)) entry.info.push(flag("skipped-large", `over ${LIMITS.maxBytes} bytes or ${LIMITS.maxLines} lines`));
      else { const r = detect(ho, hn, lang); entry.flags.push(...r.flags); entry.info.push(...r.info, flag("scanned-hunks", "file over the size limit: changed hunks only")); }
    } else {
      const r = detect(oldText ?? "", newText ?? "", lang);
      entry.flags.push(...r.flags); entry.info.push(...r.info);
      entry.assertions = [r.assertionsOld, r.assertionsNew];
    }
    files.push(entry);
  }
  if (sourceChanged) {
    for (const e of files) {
      const i = e.info.findIndex((x) => x.kind === "expected-value-edited");
      if (i >= 0) { e.info.splice(i, 1); e.flags.push(flag("expected-value-edited-with-source", "an expected value changed in the same diff as the code under test")); }
    }
  }
  for (const e of files) {
    for (const f of e.flags) flags.push({ file: e.path, ...f });
    for (const f of e.info) info.push({ file: e.path, ...f });
  }
  return { flags, info, files };
  function collect(entry) { files.push(entry); }
}

// ---------------------------------------------------------------- red -> green proof

// Linux: every live descendant of pid (ppid walk over /proc), with its start time so a
// reused pid is never killed. A grandchild that calls setsid leaves the process group but
// keeps its parent link while the parent lives, so snapshots taken during the run see it.
// Other systems: no /proc; a setsid grandchild there is a known limit (docs/verification.md).
function descendants(pid) {
  if (process.platform !== "linux") return [];
  let ents; try { ents = fs.readdirSync("/proc"); } catch { return []; }
  const kids = new Map();
  for (const e of ents) {
    if (!/^\d+$/.test(e)) continue;
    let st; try { st = fs.readFileSync(`/proc/${e}/stat`, "utf8"); } catch { continue; }
    const f = st.slice(st.lastIndexOf(")") + 2).split(" ");
    const ppid = Number(f[1]), start = f[19];
    if (!kids.has(ppid)) kids.set(ppid, []);
    kids.get(ppid).push({ pid: Number(e), start });
  }
  const out = [], todo = [pid];
  while (todo.length) for (const k of kids.get(todo.pop()) ?? []) { out.push(k); todo.push(k.pid); }
  return out;
}
function startTime(pid) { try { const st = fs.readFileSync(`/proc/${pid}/stat`, "utf8"); return st.slice(st.lastIndexOf(")") + 2).split(" ")[19]; } catch { return null; } }
function killSeen(seen) {
  for (const [pid, start] of seen) if (startTime(pid) === start) { try { process.kill(pid, "SIGKILL"); } catch { /* gone */ } }
}

function killTree(child, env) {
  if (process.platform === "win32") {
    const tk = systemTool("taskkill", { env });
    if (tk) { try { spawnResolved({ cmd: tk, prefix: [] }, ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); return; } catch { /* fall through */ } }
    child.kill("SIGKILL");
    return;
  }
  try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }
}

/**
 * Run argv in cwd, time-boxed, no shell. argv[0] is a program name (resolved here) or an
 * already resolved command from safe-spawn. On the time box the whole process tree is
 * killed (a process group on POSIX, taskkill /T on Windows). Resolves
 * { exit, timedOut, ms, tail, error? }; `tail` is the last 256 KB of output, for parsers
 * only (evidence stores counts, not output).
 */
export function runTimeBoxed(argv, { cwd, timeoutMs = 120000, env = process.env } = {}) {
  const t0 = Date.now();
  // A run started from inside `node --test` must not report to that runner.
  if (env.NODE_TEST_CONTEXT !== undefined) { env = { ...env }; delete env.NODE_TEST_CONTEXT; }
  return new Promise((resolve) => {
    let child;
    try { child = spawnResolved(typeof argv[0] === "string" ? resolveCommand(argv[0], { env }) : argv[0], argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" }); }
    catch (e) { resolve({ exit: null, timedOut: false, ms: 0, error: e.message }); return; }
    let tail = "", done = false, timedOut = false;
    const seen = new Map();
    const snap = () => { for (const d of descendants(child.pid)) seen.set(d.pid, d.start); };
    const poll = process.platform === "linux" ? setInterval(snap, 100) : null;
    poll?.unref?.();
    activeChildren.add(child); hookExit();
    const keep = (d) => { tail = (tail + d).slice(-262144); };
    child.stdout.on("data", keep); child.stderr.on("data", keep);
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); if (poll) clearInterval(poll); activeChildren.delete(child); killSeen(seen); resolve({ ...r, timedOut, ms: Date.now() - t0, tail }); };
    const timer = setTimeout(() => { timedOut = true; snap(); killTree(child, env); killSeen(seen); }, timeoutMs);
    child.on("error", (e) => finish({ exit: null, error: e.message }));
    // 'exit', not 'close': a grandchild holding the pipes open must not hold the result.
    child.on("exit", (code) => {
      // Whatever the run left behind (`sh -c "sleep 32 & exit 0"`) goes with it.
      if (process.platform !== "win32") { try { process.kill(-child.pid, "SIGKILL"); } catch { /* group already gone */ } }
      killSeen(seen);
      const drain = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); finish({ exit: code }); }, 200);
      child.on("close", () => { clearTimeout(drain); finish({ exit: code }); });
    });
  });
}

/**
 * Dependencies are SHARED, not isolated: node_modules, .venv and venv of the repo are
 * symlinked (junctions on Windows) into the throwaway worktrees. A test command that
 * writes into them writes into the user's copy.
 */
export function linkDeps(repo, wt) {
  for (const d of ["node_modules", ".venv", "venv"]) {
    const src = path.join(repo, d);
    if (!fs.existsSync(src) || fs.existsSync(path.join(wt, d))) continue;
    try { fs.symlinkSync(src, path.join(wt, d), process.platform === "win32" ? "junction" : "dir"); } catch { /* run without it */ }
  }
}

// Throwaway worktrees still on disk; removed on exit and on Ctrl-C too.
const live = new Map(); // worktree dir -> { repo, root }
const activeChildren = new Set();
let hooked = false;
function cleanupAll() {
  for (const child of activeChildren) killTree(child, process.env);
  activeChildren.clear();
  for (const [wt, { repo, root }] of live) {
    gitRunner(repo, process.env)(["worktree", "remove", "--force", wt], { allowFail: true });
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  live.clear();
}
function hookExit() {
  if (hooked) return; hooked = true;
  process.on("exit", cleanupAll);
  for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { cleanupAll(); process.kill(process.pid, sig); });
}

/**
 * A detached worktree of `sha` under a fresh temp folder: no hooks run (hooksPath points
 * at an empty folder), the user's tree is untouched. Returns { dir, remove() }.
 */
export function throwawayWorktree(repo, sha, env = process.env) {
  if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error("throwawayWorktree: a resolved SHA is required");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ad-verify-wt-"));
  const hooks = path.join(root, "no-hooks"); fs.mkdirSync(hooks);
  const dir = path.join(root, "wt");
  hookExit();
  live.set(dir, { repo, root });
  gitRunner(repo, env)(["-c", `core.hooksPath=${hooks}`, "worktree", "add", "--detach", "--end-of-options", dir, sha]);
  const inWt = gitRunner(dir, env);
  return {
    dir,
    /** git inside the worktree; the user's hooks never run (hooksPath = an empty folder). */
    git: (args, opts) => inWt(["-c", `core.hooksPath=${hooks}`, ...args], opts),
    remove() {
      gitRunner(repo, env)(["-c", `core.hooksPath=${hooks}`, "worktree", "remove", "--force", dir], { allowFail: true });
      live.delete(dir);
      fs.rmSync(root, { recursive: true, force: true });
      gitRunner(repo, env)(["worktree", "prune"], { allowFail: true });
    },
  };
}

/**
 * Red -> green proof for a fix. The fix's test files are put on top of the base code
 * (expected: the command fails), then the fix itself is checked out (expected: it passes).
 * Both runs happen in throwaway detached worktrees; the user's tree is never touched.
 * Dependencies are shared with the repo (see linkDeps).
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
  let fixSha, baseSha;
  try { fixSha = resolveCommit(repo, fix, env); baseSha = resolveCommit(repo, base ?? `${fixSha}^1`, env); }
  catch (e) { return { status: "error", tests: [], detail: e.message }; }
  const carry = tests ?? changedFiles({ repo, base: baseSha, head: fixSha, env })
    .filter((f) => f.status !== "D" && (isTestFile(f.path, git(["show", `${fixSha}:${f.path}`], { allowFail: true }) ?? "") || isSnapshotFile(f.path)))
    .map((f) => f.path);
  if (!carry.length) return { status: "no-tests", tests: [], detail: "the fix changes no test file: nothing can go red first" };
  const wts = [];
  try {
    const wb = throwawayWorktree(repo, baseSha, env); wts.push(wb);
    const wh = throwawayWorktree(repo, fixSha, env); wts.push(wh);
    wb.git(["checkout", fixSha, "--", ...carry]);
    linkDeps(repo, wb.dir); linkDeps(repo, wh.dir);
    const b = await runTimeBoxed(command, { cwd: wb.dir, timeoutMs, env });
    if (b.timedOut) return { status: "timeout", base: strip(b), tests: carry };
    if (b.exit === 0) return { status: "not-red", base: strip(b), tests: carry, detail: "the new tests already pass on the base code" };
    const hr = await runTimeBoxed(command, { cwd: wh.dir, timeoutMs, env });
    if (hr.timedOut) return { status: "timeout", base: strip(b), head: strip(hr), tests: carry };
    return { status: hr.exit === 0 ? "proven" : "not-green", base: strip(b), head: strip(hr), tests: carry };
  } catch (e) {
    return { status: "error", tests: carry, detail: e.message };
  } finally {
    for (const w of wts) w.remove();
  }
}
const strip = ({ exit, timedOut, ms, error }) => ({ exit, timedOut, ms, ...(error ? { error } : {}) });
