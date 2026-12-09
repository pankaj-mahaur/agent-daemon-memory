// A small line diff and the edit model for proposals that change an existing file.
//
// The model never writes a patch (a model's unified diff rarely applies): it names exact
// edits, { old, new }, each `old` appearing exactly once in the file, and/or text to append.
// applyEdits() applies them; unifiedDiff() makes the ready diff the user reads at review.
// Both are deterministic and need no process.

import { MAX_DIFF_LINES } from "./util.mjs";

/**
 * Apply edits then append to a text.
 * @returns {{ok:true, text:string}|{ok:false, why:string}}
 */
export function applyEdits(text, { edits = [], append = "" } = {}) {
  let out = String(text);
  const eol = out.includes("\r\n") ? "\r\n" : "\n";
  const fit = (s) => (eol === "\r\n" ? String(s).replace(/\r?\n/g, "\r\n") : String(s));
  for (const [i, e] of edits.entries()) {
    const old = fit(e.old);
    if (!old) return { ok: false, why: `edit ${i + 1}: old text is empty` };
    const first = out.indexOf(old);
    if (first < 0) return { ok: false, why: `edit ${i + 1}: the old text isn't in the file` };
    if (out.indexOf(old, first + 1) >= 0) return { ok: false, why: `edit ${i + 1}: the old text appears more than once` };
    out = out.slice(0, first) + fit(e.new) + out.slice(first + old.length);
  }
  if (append) {
    const add = fit(String(append).replace(/^\s+|\s+$/g, ""));
    out = `${out.replace(/\s*$/, "")}${eol}${eol}${add}${eol}`;
  }
  return { ok: true, text: out };
}

const splitLines = (t) => (t === "" ? [] : t.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"));

/**
 * A unified diff of two texts (3 lines of context). `null` old = a new file.
 * @returns {{text:string, lines:number, tooLarge:boolean}}
 */
export function unifiedDiff(oldText, newText, { path = "file", context = 3 } = {}) {
  const a = splitLines(oldText ?? "");
  const b = splitLines(newText ?? "");
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  if (A.length * B.length > 4_000_000) return { text: `--- a/${path}\n+++ b/${path}\n(diff too large to show)\n`, lines: Infinity, tooLarge: true };
  // LCS table over the changed middle only.
  const n = A.length;
  const m = B.length;
  const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = A[i] === B[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const ops = a.slice(0, pre).map((l) => [" ", l]);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) ops.push([" ", A[i++]]), j++;
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) ops.push(["-", A[i++]]);
    else ops.push(["+", B[j++]]);
  }
  for (const l of a.slice(a.length - suf)) ops.push([" ", l]);
  // Hunks: runs of changes with `context` lines either side.
  const changed = ops.map((o, k) => (o[0] === " " ? -1 : k)).filter((k) => k >= 0);
  if (!changed.length) return { text: "", lines: 0, tooLarge: false };
  const hunks = [];
  let start = Math.max(0, changed[0] - context);
  let end = Math.min(ops.length, changed[0] + context + 1);
  for (const k of changed.slice(1)) {
    if (k - context <= end) end = Math.min(ops.length, k + context + 1);
    else {
      hunks.push([start, end]);
      start = Math.max(0, k - context);
      end = Math.min(ops.length, k + context + 1);
    }
  }
  hunks.push([start, end]);
  const lines = [`--- ${oldText === null ? "/dev/null" : `a/${path}`}`, `+++ b/${path}`];
  let oldLine = 1;
  let newLine = 1;
  let cursor = 0;
  for (const [s, e] of hunks) {
    for (; cursor < s; cursor++) {
      if (ops[cursor][0] !== "+") oldLine++;
      if (ops[cursor][0] !== "-") newLine++;
    }
    const slice = ops.slice(s, e);
    const oc = slice.filter((o) => o[0] !== "+").length;
    const nc = slice.filter((o) => o[0] !== "-").length;
    lines.push(`@@ -${oc ? oldLine : oldLine - 1},${oc} +${nc ? newLine : newLine - 1},${nc} @@`);
    for (const [k, l] of slice) lines.push(k + l);
    for (; cursor < e; cursor++) {
      if (ops[cursor][0] !== "+") oldLine++;
      if (ops[cursor][0] !== "-") newLine++;
    }
  }
  return { text: `${lines.join("\n")}\n`, lines: lines.length - 2, tooLarge: false };
}

/** Is a diff within the cap (200 lines)? */
export const withinDiffCap = (d) => !d.tooLarge && d.lines <= MAX_DIFF_LINES;
