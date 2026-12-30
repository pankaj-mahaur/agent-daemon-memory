// The one block that stays for an agent working alone: a deny, never an ask, on deleting, moving away or emptying the
// host's own folder and the memory folder:
//
//   ~/.claude            the folder (or one above it), settings.json, settings.local.json, CLAUDE.md, the whole projects or skills folder
//   ~/.claude.json       the host's own record
//   ~/.agent-daemon      the folder (or one above it), its database, its keys, the whole memory folder
//
// (CLAUDE_CONFIG_DIR and AD_ROOT name further ones.) One project inside projects/, one skill, a cache folder and every
// ordinary edit pass. It reads a shell line with the rules' parser (rules/shell.mjs): chains, `sh -c`, wrappers, a `cd`
// before the delete, home spellings, globs, links, the line's own simple variables; and the file tools that delete, move
// or empty. What it can't read (a target built at run time, a script file) passes: it guards against accidents, it is no
// sandbox. So does a line that takes too many steps. The user switches it off with `protect off` (delete-block-switch.mjs).
//
//   deleteBlock(input, { host, platform, home, root, env, realpath, readFile }) → null | { target, why }

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commandsIn, programName } from "../rules/shell.mjs";
import { dialectOf } from "../rules/match.mjs";
import { callOf } from "./tool-before.mjs";

const DELETE = /^(?:rm|rmdir|unlink|shred|trash|trash-put|rimraf|del|erase|rd|remove-item|ri)$/;
const MOVE = /^(?:mv|move|move-item|mi|ren|rename-item|rni)$/;
const CD = /^(?:cd|chdir|pushd|popd|set-location|sl|push-location|pop-location)$/;
const LISTING = /^(?:get-childitem|gci|get-item|gi|ls|dir)$/;
// Cheap first look: a word that can delete, move or empty something. Most calls have none.
const TRIGGER = /\b(?:rm|rmdir|unlink|shred|trash|rimraf|del|erase|rd|ri|mv|move|mi|ren|rni|truncate|rsync|robocopy|rmtree|removedirs|clear-content|clc|set-content|sc|out-file|new-item|ni)\b|remove|rename|delete|move-item|unlinkSync|rm(?:dir)?Sync|\bclean\b|\/dev\/(?:null|zero)|(?<![0-9=-])>(?!>)/i;

const segsOf = (p) => String(p).split(/[\\/]+/).filter(Boolean);
const isGlob = (x) => /[*?[]/.test(x);
// The most paths and expansions looked at, and the longest time: past either the call passes.
const MAX_STEPS = 20_000;
const MAX_MS = 700;
const STOP = Symbol("too much to read");
const step = (c) => {
  if (++c.steps.n > MAX_STEPS || Date.now() > c.steps.until) throw STOP;
};

/** Glob against a text, in time that only grows with their lengths: *, ?, [set]. */
function globMatches(pat, text) {
  let p = 0, t = 0, star = -1, from = 0;
  while (t < text.length) {
    const end = pat[p] === "[" ? pat.indexOf("]", p + 2) : -1;
    const set = end > 0 ? pat.slice(p + 1, end) : null;
    const inSet = set !== null && [...set.replace(/^[!^]/, "").matchAll(/(.)-(.)|(.)/gs)].some((m) => (m[3] ? m[3] === text[t] : m[1] <= text[t] && text[t] <= m[2])) !== /^[!^]/.test(set);
    if (pat[p] === "*") (star = p++), (from = t);
    else if (p < pat.length && (set !== null ? inSet : pat[p] === "?" || pat[p] === text[t])) (p = set !== null ? end + 1 : p + 1), t++;
    else if (star < 0) return false;
    else (p = star + 1), (t = ++from);
  }
  while (pat[p] === "*") p++;
  return p === pat.length;
}

/** Does a glob part match this name? A leading wildcard skips dot names, as the shell does, unless the part is all stars. */
function segMatches(pat, name) {
  if (pat === name) return true;
  if (!isGlob(pat) || pat.length > 256) return false;
  if (/^\*+$/.test(pat)) return true;
  return !(name.startsWith(".") && /^[*?]/.test(pat)) && globMatches(pat, name);
}

/** Do the pattern's parts name this path, or a folder above it? (`**` is any number of folders.) */
function covers(pat, segs, i = 0, j = 0) {
  if (i === pat.length) return true;
  if (pat[i] === "**") return i === pat.length - 1 ? j <= segs.length : [...segs.keys(), segs.length].some((k) => k >= j && covers(pat, segs, i + 1, k));
  return j < segs.length && segMatches(pat[i], segs[j]) && covers(pat, segs, i + 1, j + 1);
}

/** The folders and files kept, and how paths are spelled here. */
function contextOf({ windows, foldCase, home, root, env, realpath }) {
  const pm = windows ? path.win32 : path.posix;
  const real = (p) => {
    // The deepest part that exists, resolved through links, with the rest as written.
    const tail = [];
    for (let cur = p, i = 0; i < 64; i++) {
      try {
        return pm.join(realpath(cur), ...tail);
      } catch {
        const up = pm.dirname(cur);
        if (up === cur) return p;
        tail.unshift(pm.basename(cur));
        cur = up;
      }
    }
    return p;
  };
  const fold = foldCase ? (s) => s.toLowerCase() : (s) => s;
  const given = (v) => (typeof v === "string" && pm.isAbsolute(v) ? [v] : []);
  const claude = [pm.join(home, ".claude"), ...given(env.CLAUDE_CONFIG_DIR)];
  const roots = [pm.join(home, ".agent-daemon"), ...given(env.AD_ROOT), ...given(root)];
  const kept = [];
  const seen = new Set();
  const keep = (p, kind) => {
    for (const x of new Set([p, real(p)])) {
      const segs = segsOf(fold(x));
      const id = `${kind}\0${segs.join("/")}`;
      if (seen.has(id)) continue;
      seen.add(id);
      kept.push({ path: p, segs, kind });
    }
  };
  for (const d of claude) {
    keep(d, "home");
    for (const f of ["settings.json", "settings.local.json", "CLAUDE.md", ".claude.json"]) keep(pm.join(d, f), "file");
    for (const f of ["projects", "skills"]) keep(pm.join(d, f), "folder");
  }
  keep(pm.join(home, ".claude.json"), "file");
  for (const d of roots) {
    keep(d, "home");
    keep(pm.join(d, "memory"), "folder");
    for (const f of ["episodic.db", "episodic.db-wal", "episodic.db-shm", "memory/wrapup.key", "memory/pack-agent.key"]) keep(pm.join(d, f), "data");
  }
  // One look at the disk per path.
  const known = new Map();
  const realOnce = (p) => {
    if (!known.has(p)) known.set(p, real(p));
    return known.get(p);
  };
  return { windows, pm, real: realOnce, fold, home, env, kept, steps: { n: 0, until: Date.now() + MAX_MS } };
}

/**
 * The kept path a delete of `target` (absolute, may hold globs) would take, or null.
 * kinds: only these kinds count; below: `target` is a folder whose contents go.
 */
function hit(target, c, { kinds = null, slash = false } = {}) {
  step(c);
  const parts = target.split(/[\\/]/);
  const g = parts.findIndex(isGlob);
  // Through links: the folder the name sits in; the target itself when it ends in a slash or a glob starts below it.
  const sep = c.windows ? "\\" : "/";
  const head = g < 0 ? target : parts.slice(0, g).join(sep) || sep;
  const realHead = g < 0 && !slash ? c.pm.join(c.real(c.pm.dirname(head)), c.pm.basename(head)) : c.real(head);
  const spelled = [target, g < 0 ? realHead : c.pm.join(realHead, ...parts.slice(g))];
  for (const t of new Set(spelled)) {
    // (`**` twice in a row is `**` once; a pattern far longer than any kept path names none.)
    const pat = segsOf(c.fold(t)).filter((x, i, all) => x !== "**" || all[i - 1] !== "**");
    if (pat.length > 64) continue;
    for (const k of c.kept) {
      if (kinds && !kinds.includes(k.kind)) continue;
      if (covers(pat, k.segs)) return k.path;
      // Everything in a kept folder: projects/*, skills/**.
      if (k.kind === "folder" && pat.length === k.segs.length + 1 && /^\.?\*+$/.test(pat.at(-1)) && covers(pat.slice(0, -1), k.segs) && !pat.slice(0, -1).includes("**")) return k.path;
    }
  }
  return null;
}

// ---- words to paths ----------------------------------------------------------------------

/** {a,b} written out, at most 64 words. */
function braces(word) {
  const out = [];
  const go = (w) => {
    const m = out.length < 64 && w.length < 4096 ? /(?<!\$)\{([^{},]*,[^{}]*)\}/.exec(w) : null;
    if (!m) return void out.push(w);
    for (const x of m[1].split(",")) go(w.slice(0, m.index) + x + w.slice(m.index + m[0].length));
  };
  go(word);
  return out;
}

const unquote = (s) => s.replace(/^(["'])(.*)\1$/s, "$2");

/** The line's own simple variables: name → its values. A name set more than once can't be read (null). */
function variablesOf(text, bash) {
  const vars = new Map();
  // A quoted ~ stays a plain character in a POSIX shell.
  const value = (w) => (bash && /^["']~/.test(w) ? `./${unquote(w)}` : unquote(w));
  const set = (name, values) => vars.set(name, vars.has(name) ? null : values);
  // A `NAME=x command` prefix is that command's environment, not the line's variable.
  for (const m of text.matchAll(/(?:^|[\s;&|({])(?:([A-Za-z_]\w*)=|\$([A-Za-z_]\w*)[ \t]*=[ \t]*)("[^"\n]*"|'[^'\n]*'|\$\([^()\n]*\)|[^\s;&|()"']*)(?=[ \t]*(?:[;&|)}\r\n]|$))/g)) set(m[1] ?? m[2], [value(m[3])]);
  for (const m of text.matchAll(/\bfor\s+([A-Za-z_]\w*)\s+in\s+([^;\n]*)/g)) set(m[1], m[2].trim().split(/\s+/).map(value));
  for (const m of text.matchAll(/\bforeach\s*\(\s*\$([A-Za-z_]\w*)\s+in\s+([^()\n]*)\)/gi)) set(m[1], m[2].split(",").map((x) => unquote(x.trim())));
  return vars;
}

const VAR = /\$\{env:(\w+)\}|\$env:(\w+)|\$\{(\w+)(?::?([-?=])([^{}]*))?\}|\$(\w+)|%(\w+)%/i;

/** A word with its variables filled in: every value it can have, or [] when one can't be read. */
function expand(word, c, vars, cwd, depth = 0) {
  step(c);
  const m = VAR.exec(word);
  if (!m) return /[$`]/.test(word.replace(/\$$/, "")) ? [] : [word];
  if (depth > 8) return [];
  const name = m[1] ?? m[2] ?? m[3] ?? m[6] ?? m[7];
  const up = name.toUpperCase();
  let values;
  if (vars.has(name)) values = vars.get(name);
  else if (/^(?:HOME|USERPROFILE|HOMEPATH)$/.test(up)) values = c.home ? [c.home] : null;
  else if (up === "HOMEDRIVE") values = [""];
  else if (name === "PWD") values = cwd ? [cwd] : null;
  else if (["CLAUDE_CONFIG_DIR", "AD_ROOT"].includes(up) && c.env[up]) values = [c.env[up]];
  else values = m[4] && m[4] !== "?" ? [m[5]] : null;
  return (values ?? []).slice(0, 64).flatMap((v) => expand(word.slice(0, m.index) + v + word.slice(m.index + m[0].length), c, vars, cwd, depth + 1)).slice(0, 64);
}

/** The absolute paths a word names: [{ path, slash }]. Unknown ones are left out. */
function pathsOf(word, c, vars, cwd) {
  const out = [];
  for (const b of braces(String(word ?? ""))) {
    for (let w of expand(b, c, vars, cwd)) {
      if (!w) continue;
      if (/^~(?=[\\/]|$)/.test(w)) {
        if (!c.home) continue;
        w = c.home + w.slice(1);
      }
      w = w.replace(/^(?:Microsoft\.PowerShell\.Core\\)?FileSystem::/i, "");
      if (c.windows) w = w.replace(/^[\\/]{2}[?.][\\/]/, "").replace(/^\/(?:cygdrive\/|mnt\/)?([a-z])(?=\/|$)/i, "$1:/");
      if (!c.pm.isAbsolute(w)) {
        if (!cwd) continue;
        w = c.pm.join(cwd, w);
      }
      const n = c.pm.normalize(w);
      out.push({ path: n.length > 1 ? n.replace(/(?<=[^\\/:])[\\/]+$/, "") : n, slash: /[\\/]\.?$/.test(w) });
    }
  }
  return out;
}

// ---- what a command deletes --------------------------------------------------------------

/** The words of a command that aren't options. valued: options whose next word is their value. */
function plainWords(args, valued = []) {
  const out = [];
  for (let i = 0, end = false; i < args.length; i++) {
    if (!end && args[i] === "--") end = true;
    else if (!end && valued.includes(args[i])) i++;
    else if (end || !/^-./.test(args[i])) out.push(args[i]);
  }
  return out;
}

/** A cmdlet's words by parameter: path (the default), dest, value; the rest (Include, Filter, ErrorAction…) is skipped. */
function cmdletWords(args) {
  const out = { path: [], dest: [], value: null, force: false, whatIf: false, narrowed: false };
  let to = "path";
  for (let i = 0; i < args.length; i++) {
    const p = /^-([a-z]+)(?::(.*))?$/i.exec(args[i])?.[1]?.toLowerCase();
    if (!p) {
      if (args[i] === "Join-Path" && args.length > i + 2) out[to]?.push(`${args[i + 1]}\\${args[i + 2]}`), (i += 2);
      else if (to === "value") (out.value = args[i]), (to = "path");
      else if (to === "skip") to = "path";
      else if (to === "dest") out.dest.push(args[i]), (to = "path");
      else if (to) out[to].push(args[i]);
    } else if (/^(?:recurse|r|re\w*|verbose|passthru|nonewline|confirm|append|hidden|file|directory)$/.test(p)) to = "path";
    else if (/^f(?:o\w*)?$/.test(p)) (out.force = true), (to = "path");
    else if (/^(?:whatif|wi)$/.test(p)) out.whatIf = true;
    else if (/^(?:path|literalpath|lp|pspath|p|filepath)$/.test(p)) to = "path";
    else if (/^(?:destination|des\w*|newname)$/.test(p)) to = "dest";
    else if (/^(?:value|v|inputobject)$/.test(p)) (out.value = ""), (to = "value");
    else {
      // Its one value is skipped; Include and Exclude can take a list.
      if (/^(?:include|filter|exclude)$/.test(p)) out.narrowed = true;
      to = /^(?:include|exclude)$/.test(p) ? null : "skip";
    }
  }
  return out;
}

/** What a find that deletes takes: → the first kept path it surely hits, or null (a test it can't judge passes). */
function findDeletes(args, c, at) {
  const first = args.findIndex((a) => /^[-(!]/.test(a) && !/^-(?:[HLP]|O\d?)$/.test(a));
  const starts = args.slice(0, first < 0 ? args.length : first).filter((a) => !a.startsWith("-"));
  const rest = first < 0 ? [] : args.slice(first);
  const act = rest.findIndex((a) => /^-(?:(?:exec|ok)(?:dir)?|delete)$/.test(a));
  const looks = act < 0 ? rest : rest.slice(0, act);
  const tests = []; // each: (path parts, folder?, depth) → true, false or null (can't tell); all of them must hold
  let min = 0;
  let max = Infinity;
  let named = false;
  for (let i = 0, not = false; i < looks.length; i++) {
    const a = looks[i];
    const v = String(looks[i + 1] ?? "");
    let is = null;
    if (a === "!" || a === "-not") {
      not = !not;
      continue;
    }
    if (/^-(?:print0?|depth|d|xdev|mount|follow|noleaf|true|prune|a|and)$/.test(a)) continue;
    if (a === "-mindepth" || a === "-maxdepth") {
      if (a === "-mindepth") min = Number(v) || 0;
      else max = Number(v) || 0;
      i++;
      continue;
    }
    if (/^-i?(?:name|path|wholename)$/.test(a)) {
      const pat = a[1] === "i" ? v.toLowerCase() : c.fold(v);
      const low = (x) => (a[1] === "i" ? x.toLowerCase() : x);
      is = /name$/.test(a) && !/whole/.test(a) ? (segs) => (/^\*+$/.test(pat) ? true : segMatches(pat, low(segs.at(-1)))) : (segs) => globMatches(pat.slice(0, 1024), low(`/${segs.join("/")}`));
      if (not || !/^\*+$/.test(pat)) named = true;
    } else if (a === "-type" || a === "-xtype") is = (segs, folder) => v.split(",").includes(folder ? "d" : "f");
    else if (!/^-/.test(a) || /^-(?:o|or)$/.test(a)) return null;
    if (is) i++;
    else while (looks[i + 1] !== undefined && !/^[-(!]/.test(looks[i + 1])) i++;
    const flip = not;
    tests.push(is ? (segs, folder) => is(segs, folder) !== flip : () => null);
    not = false;
  }
  // Every file below goes when nothing but a type or the top level is left out.
  const typed = looks.findIndex((a) => a === "-type");
  const all = !named && min < 2 && max > 0 && tests.length === (typed < 0 ? 0 : 1) && (typed < 0 || (looks[typed + 1] === "f" && !looks.includes("!") && !looks.includes("-not")));
  for (const t of (starts.length ? starts : ["."]).flatMap((w) => at(w))) {
    step(c);
    const start = segsOf(c.fold(c.real(t.path)));
    for (const k of c.kept) {
      if (!covers(start, k.segs)) continue;
      const depth = k.segs.length - start.length;
      const folder = !["file", "data"].includes(k.kind);
      if (depth > max) continue;
      if (depth >= min && tests.every((is) => is(k.segs, folder) === true)) return k.path;
      if (all && folder && depth < max) return k.path;
    }
  }
  return null;
}

/** The literal paths a script given on the command line (python -c, node -e, a here-document) deletes. */
function codeTargets(code) {
  const Q = String.raw`(?:'([^'\n]*)'|"([^"\n]*)"|\x60([^\x60\n]*)\x60)`;
  let s = String(code).slice(0, 64 * 1024);
  s = s.replace(/(?:require\(\s*['"](?:node:)?os['"]\s*\)\.|os\.)?homedir\(\)|process\.env\.(?:HOME|USERPROFILE)|(?:pathlib\.)?Path\.home\(\)|os\.environ\[\s*['"]HOME['"]\s*\]|os\.path\.expanduser\(\s*['"]~['"]\s*\)/g, "'~'");
  s = s.replace(/\$\{\s*'~'\s*\}/g, "~").replace(/(?:os\.path\.)?expanduser\(\s*(['"][^'"\n]*['"])\s*\)|(?:pathlib\.)?Path\(\s*(['"][^'"\n]*['"])\s*\)(?:\.expanduser\(\))?/g, (m, a, b) => a ?? b);
  // A path put in a plain variable first, set once: its value where it is used. Twice, for one built from another.
  for (let round = 0; round < 3; round++) {
    s = s.replace(/(?:require\(\s*['"](?:node:)?path['"]\s*\)\.|(?:os\.)?path\.|(?<![\w.]))join\(\s*((?:'[^'\n]*'|"[^"\n]*")(?:\s*,\s*(?:'[^'\n]*'|"[^"\n]*"))*)\s*,?\s*\)/g, (m, list) => `'${[...list.matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map((x) => x[1] ?? x[2]).join("/")}'`);
    s = s.replace(/'~'\s*[+/]\s*['"]\/?([^'"\n]*)['"]/g, "'~/$1'");
    const vars = new Map();
    for (const m of s.matchAll(/(?:^|[;\n{(]|\b(?:const|let|var))[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)[ \t]*(?:(['"])([^'"\n]*)\2[ \t]*(?=[;\n,)]|$))?/g)) vars.set(m[1], vars.has(m[1]) || m[3] === undefined ? null : m[3]);
    s = s.replace(/([(,][ \t]*)([A-Za-z_]\w*)(?=[ \t]*[,)+/])|\b([A-Za-z_]\w*)(?=\.(?:unlink|rmdir|rmtree|rename)\()/g, (m, lead, a, b) => (vars.get(a ?? b) ? `${lead ?? ""}'${vars.get(a ?? b)}'` : m));
  }
  // The delete is the os, shutil or fs one, or a bare name: a list's own remove() deletes no file.
  const owner = String.raw`(?:\b(?:os|shutil|fs\w*|promises|FileUtils|File|Dir|Deno|rimraf)\.|require\([^()\n]*\)(?:\.promises)?\.|(?<![\w.$)\]]))`;
  const calls = [new RegExp(String.raw`${owner}(?:rmtree|removedirs|rmSync|rmdirSync|unlinkSync|rm|rmdir|remove|unlink|rm_rf|rm_r|renameSync|rename|move|delete|removeSync|rimraf|Move)\s*\(\s*${Q}`, "g"), new RegExp(String.raw`${Q}\s*\.\s*(?:unlink|rmdir|rmtree|rename)\(`, "g")];
  return calls.flatMap((re) => [...s.matchAll(re)].map((m) => m[1] ?? m[2] ?? m[3])).filter((x) => /^(?:[~/]|[A-Za-z]:[\\/])/.test(x));
}

/** Does this command print nothing (so `> file` leaves the file empty)? */
function printsNothing(f, text, target) {
  const [prog, ...args] = [programName(f.argv[0] ?? "").toLowerCase(), ...f.argv.slice(1)];
  if (!f.argv.length) {
    // `> f` alone (and PowerShell's `$null > f`), not the end of a `{ …; } > f` or a loop.
    const last = segsOf(target).at(-1)?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") ?? "";
    return new RegExp(String.raw`(?:^|[;&|\n({]|\b(?:do|then|else)\b|\$null|""|'')[ \t]{0,20}\d?(?:>\|?|&>)[ \t]{0,20}[^\s;&|>]{0,300}${last}`).test(text);
  }
  if (prog === ":" || prog === "true") return true;
  if (/^(?:echo|printf|write-output)$/.test(prog)) return !args.some((a, i) => a.trim() && !(i === 0 && /^-[neE]+$/.test(a)));
  return prog === "cat" && args.length > 0 && args.every((a) => a === "/dev/null");
}

/** `[ -e F ] || : > F`: the command before tested the same file, and this one only makes it when it is missing. */
const makesMissing = (before, at, target, text) =>
  Boolean(before?.argv.some((a) => /^-[efs]$/.test(a)) && before.argv.some((a) => !a.startsWith("-") && at(a).some((x) => x.path === target))) && (/!\s{1,9}-[efs]\b/.test(text) || text.includes("||"));

function commandHit(f, c, at, text, before) {
  const prog = programName(f.argv[0] ?? "").toLowerCase();
  const args = f.argv.slice(1).map(String);
  const first = (words, o = {}) => {
    for (const w of words) for (const t of at(w)) {
      const k = hit(t.path, c, { ...o, slash: o.slash || t.slash });
      if (k) return k;
    }
    return null;
  };
  const EMPTY = { kinds: ["file", "data"], slash: true };

  for (const r of f.redirects ?? []) {
    if (!r.write || /^(?:\d*|&)>>/.test(r.op) || /^2/.test(r.op)) continue;
    for (const t of at(r.target)) {
      const k = hit(t.path, c, EMPTY);
      if (!k || makesMissing(before, at, t.path, text)) continue;
      // An ordinary write passes; one that leaves the file empty (no output, or a command that reads the same file) doesn't.
      const chain = [];
      for (let p = f; p && chain.length < 16; p = p.pipedFrom) chain.push(...(p.argv ?? []).slice(1));
      if (c.kept.some((x) => x.path === k && x.kind === "data") || printsNothing(f, text, t.path) || (!/^(?:echo|printf)$/.test(prog) && chain.some((w) => at(w).some((x) => x.path === t.path)))) return k;
    }
  }
  if (!prog) return null;

  const cmdlet = f.dialect === "powershell" || /^(?:remove|move|rename|set|clear|new|out)-/.test(prog);
  const ps = cmdlet ? cmdletWords(args) : null;
  if (ps?.whatIf) return null;
  if (DELETE.test(prog)) {
    const words = ps ? ps.path : plainWords(args, prog === "shred" ? ["-n", "-s"] : []).filter((a) => !(f.dialect === "cmd" && /^\/[a-z]/i.test(a)));
    if (words.length || !f.pipedFrom) return first(words);
    // Fed by a pipe: what echo, printf, find or a listing names.
    const from = programName(f.pipedFrom.argv[0] ?? "").toLowerCase();
    const src = f.pipedFrom.argv.slice(1).map(String);
    if (from === "find") return findDeletes(src, c, at);
    if (from === "echo" || from === "printf") return first(src.flatMap((x) => x.split(/\s+/)));
    if (!ps || !LISTING.test(from)) return null;
    const listed = cmdletWords(src);
    return listed.narrowed ? null : first(listed.path.map((p) => (/^(?:get-item|gi)$/.test(from) || isGlob(p) ? p : `${p}/*`)));
  }
  if (MOVE.test(prog)) {
    if (ps) return first(ps.dest.length ? ps.path : ps.path.slice(0, 1));
    const into = args.some((a) => /^(?:-t.*|--target-directory(?:=.*)?)$/.test(a));
    // (Braces first: `mv x{,.bak}` is two words.)
    const words = plainWords(args, ["-t", "--target-directory", "-S", "--suffix"]).filter((a) => !(f.dialect === "cmd" && /^\/[a-z-]/i.test(a))).flatMap(braces);
    return first(into ? words : words.slice(0, -1));
  }
  if (prog === "find") {
    const run = args.findIndex((a) => /^-(?:exec|ok)(?:dir)?$/.test(a));
    const ran = programName(args[run + 1] ?? "").toLowerCase();
    return args.includes("-delete") || (run >= 0 && (DELETE.test(ran) || MOVE.test(ran) || (/^(?:ba|z|da)?sh$/.test(ran) && /\brm\b/.test(args[run + 3] ?? "")))) ? findDeletes(args, c, at) : null;
  }
  if (prog === "truncate") {
    const size = /(?:^|\s)(?:-s|--size)[\s=]*(\S+)/.exec(args.join(" "))?.[1] ?? "";
    return size.startsWith("+") ? null : first(plainWords(args, ["-s", "--size", "-r", "--reference"]), EMPTY);
  }
  if (prog === "cp" || prog === "copy") return args.includes("/dev/null") ? first(plainWords(args).slice(-1), EMPTY) : null;
  if (prog === "dd") return args.some((a) => /^if=\/dev\/(?:null|zero|u?random)$/.test(a)) ? first(args.filter((a) => a.startsWith("of=")).map((a) => a.slice(3)), EMPTY) : null;
  if (prog === "rsync") return args.some((a) => /^--delete/.test(a)) ? first(plainWords(args).slice(-1), { kinds: ["home"], slash: true }) : null;
  if (prog === "robocopy") return args.some((a) => /^\/(?:mir|purge)$/i.test(a)) ? first(args.slice(1, 2), { kinds: ["home"], slash: true }) : null;
  if (/^(?:clear-content|clc)$/.test(prog)) return first(ps.path, EMPTY);
  if (/^(?:set-content|out-file)$/.test(prog)) return (ps.value ?? ps.path[1] ?? (f.pipedFrom || /\|\s*(?:set-content|out-file)\b/i.test(text) ? "x" : "")).replace(/^\$null$/i, "").trim() ? null : first(ps.path.slice(0, 1), EMPTY);
  if (/^(?:new-item|ni)$/.test(prog)) return ps?.force && ps.value === null && !/directory|junction|link/i.test(args.join(" ")) ? first(ps.path, EMPTY) : null;
  if (prog === "git") {
    const dirAt = args.indexOf("-C");
    const base = dirAt >= 0 && args[dirAt + 1] ? at(args[dirAt + 1])[0]?.path : at(".")[0]?.path;
    const rest = args.filter((a, i) => i !== dirAt && (dirAt < 0 || i !== dirAt + 1));
    if (!base) return null;
    const inRepo = (w) => (c.pm.isAbsolute(w) || /^[~$]/.test(w) ? w : c.pm.join(base, w));
    if (rest[0] === "clean" && rest.some((a) => /^-[a-z]*f|^--force$/i.test(a)) && !rest.some((a) => /^-[a-z]*n|^--dry-run$/.test(a))) {
      const words = plainWords(rest.slice(1), ["-e", "--exclude"]);
      return first(words.length ? words.map(inRepo) : [base], { slash: true });
    }
    return rest[0] === "rm" && !rest.includes("--cached") && !rest.some((a) => a === "-n" || a === "--dry-run") ? first(plainWords(rest.slice(1)).map(inRepo)) : null;
  }
  if (/^(?:python[\d.]*|py|node|bun|deno|ruby|perl)$/.test(prog)) {
    const k = args.findIndex((a) => /^(?:-c|-e|-p|-pe|--eval|eval)$/.test(a));
    return first(codeTargets([k >= 0 ? args[k + 1] : "", ...(f.heredocs ?? [])].join("\n")));
  }
  return null;
}

function shellHit(command, call, c) {
  const text = Array.isArray(command) ? command.join(" ") : command;
  const vars = variablesOf(text, dialectOf(call) === "bash");
  // A line that sets its own HOME (a test's temp home): `~` is that folder, or unknown.
  if (vars.has("HOME")) c = { ...c, home: vars.get("HOME")?.find((h) => c.pm.isAbsolute(h)) ?? null };
  const start = typeof call.cwd === "string" && c.pm.isAbsolute(call.cwd) ? call.cwd : null;
  // Each shell's folder: a cd counts for its own shell and the ones started below it.
  const folders = new Map([["0", start]]);
  const stacks = new Map();
  let before = null;
  for (const f of commandsIn(command, { dialect: dialectOf(call), os: call.os })) {
    const scope = f.scope ?? "0";
    if (!folders.has(scope)) {
      let up = scope;
      while (up && !folders.has(up)) up = up.includes(".") ? up.slice(0, up.lastIndexOf(".")) : "0";
      folders.set(scope, folders.get(up) ?? null);
    }
    const cwd = folders.get(scope);
    // A shell started with its own HOME (`HOME=/tmp/h bash -c …`): that folder, or unknown.
    const given = f.env?.findLast((a) => a.startsWith("HOME="));
    const own = given === undefined ? c : { ...c, home: pathsOf(given.slice(5), c, vars, cwd)[0]?.path ?? null };
    const at = (w) => pathsOf(f.tildes?.includes(w) ? `./${w}` : w, own, vars, cwd);
    const prog = programName(f.argv[0] ?? "").toLowerCase();
    if (CD.test(prog)) {
      const stack = stacks.get(scope) ?? stacks.set(scope, []).get(scope);
      if (/^pop/.test(prog)) {
        folders.set(scope, f.argv.length > 1 ? null : (stack.pop() ?? null));
        continue;
      }
      const words = f.argv.slice(1).filter((a) => !/^(?:-(?:[LPe@]+|path|literalpath)|--|\/d)$/i.test(a));
      if (/^push/.test(prog)) stack.push(cwd);
      const next = words[0] === "-" || (/^push/.test(prog) && !words.length) ? [] : at(words[0] ?? "~");
      folders.set(scope, next.length === 1 && !isGlob(next[0].path) ? next[0].path : null);
      continue;
    }
    const k = commandHit(f, own, at, text, before);
    if (k) return k;
    before = f;
  }
  // .NET's own calls in a PowerShell line.
  for (const m of text.matchAll(/\[(?:System\.)?IO\.(?:Directory|File)\]::(?:Delete|Move)\(\s*(?:"([^"\n]*)"|'([^'\n]*)')/gi)) for (const t of pathsOf(m[1] ?? m[2], c, vars, start)) {
    const k = hit(t.path, c);
    if (k) return k;
  }
  return null;
}

// ---- the file tools ----------------------------------------------------------------------

function fileHit(tool, input, call, c, readFile) {
  const at = (w) => pathsOf(w, c, new Map(), typeof call.cwd === "string" ? call.cwd : null);
  const over = (w, o) => at(w).map((t) => hit(t.path, c, o)).find(Boolean) ?? null;
  const EMPTY = { kinds: ["file", "data"], slash: true };
  if (tool === "apply_patch") {
    // Delete File, and Update File with a Move to: the old name is gone.
    for (const m of String(input.patch ?? input.input ?? input.command ?? "").matchAll(/^\*\*\* (Delete|Update) File: (.+?)\s*$(\r?\n\*\*\* Move to: )?/gm)) if (m[1] === "Delete" || m[3]) {
      const k = over(m[2]);
      if (k) return k;
    }
    return null;
  }
  const file = input.file_path ?? input.path;
  if (typeof file !== "string") return null;
  if (tool === "write") return String(input.content ?? "").trim() ? over(file, { kinds: ["data"], slash: true }) : over(file, EMPTY);
  const edits = tool === "multiedit" ? (Array.isArray(input.edits) ? input.edits : []) : [input];
  if (tool === "notebookedit" || !edits.length || edits.some((e) => String(e?.new_string ?? "").trim())) return null;
  const k = over(file, EMPTY);
  if (!k) return null;
  // An edit that only removes text: does anything stay?
  try {
    let text = readFile(at(file)[0].path);
    for (const e of edits) text = e.replace_all ? text.split(String(e.old_string ?? "\0")).join("") : text.replace(String(e.old_string ?? "\0"), "");
    return text.trim() ? null : k;
  } catch {
    return null;
  }
}

/**
 * Would this call delete, move away or empty a kept folder or file?
 * @param {object} input  the hook payload ({ tool_name, tool_input, cwd })
 * @returns {null | { target: string, why: string }}  target: the kept path
 */
export function deleteBlock(input, { host = "claude", platform = process.platform, home = null, root = null, env = process.env, realpath = (p) => fs.realpathSync.native(p), readFile = (p) => fs.readFileSync(p, "utf8") } = {}) {
  const call = callOf(input, { host, platform });
  const tool = String(call.tool).toLowerCase();
  const shell = /^(?:bash|powershell|shell)$/.test(tool);
  if (!shell && !/^(?:write|edit|multiedit|notebookedit|apply_patch)$/.test(tool)) return null;
  const command = shell ? (call.input?.command ?? call.input?.cmd ?? call.input?.action?.command) : null;
  const text = Array.isArray(command) ? command.map(String).join(" ") : command;
  if (shell && (typeof text !== "string" || !TRIGGER.test(text.length > 64 * 1024 ? text.slice(0, 64 * 1024) : text))) return null;
  const windows = platform === "win32";
  const c = contextOf({ windows, foldCase: windows || platform === "darwin", home: home ?? os.homedir(), root, env, realpath });
  const patch = shell && /^\s*apply_patch\b/.test(text) ? text : null;
  let target = null;
  try {
    target = patch ? fileHit("apply_patch", { patch }, call, c, readFile) : shell ? shellHit(Array.isArray(command) ? command.map(String) : command, call, c) : fileHit(tool, call.input ?? {}, call, c, readFile);
  } catch (e) {
    if (e !== STOP) throw e;
  }
  return target ? { target, why: "this would delete, move away or empty it" } : null;
}
