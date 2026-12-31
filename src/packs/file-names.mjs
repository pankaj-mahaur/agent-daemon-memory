// Which files a text names: a note ("src/legacy-sync.mjs is started by a cron job") or a shell command ("rm src/legacy-sync.mjs").
// Both are cut into tokens the same way, so the two sides of file-notes.mjs agree. Pure string work, linear in the text; no file is touched.

/** What can't be part of a name here: white space, quotes, brackets and the shell's own signs. */
const CUT = /[\s"'`()<>|;&=,{}[\]*?$!#\u201c\u201d\u2018\u2019]+/;
/** The last part of a path that is a file: a name with an extension that starts with a letter, or one of the usual names without. */
const FILE = /^(?:[A-Za-z0-9_.@+~-]{1,100}\.[A-Za-z][A-Za-z0-9]{0,9}|\.env[A-Za-z0-9_.-]{0,40}|\.[a-z]{2,20}(?:rc|ignore)|Makefile|Dockerfile|Caddyfile|Procfile|Justfile)$/;
/** Names every folder has: such a bare name means the file at the top of the project, nothing deeper. */
const COMMON = /^(?:index|main|mod|lib|app|types|utils?|config|test|setup|__init__|page|layout|route|readme|changelog|license|package|package-lock|tsconfig|makefile|dockerfile|skill|claude|agents)(?:\.|$)/i;
export const MAX_TEXT = 20_000;
const MAX_NAME = 240;

/** A path as both sides compare it: forward slashes, no leading "./", no line number or full stop at the end. */
export function cleanName(raw) {
  let s = String(raw).replaceAll("\\", "/");
  s = s.replace(/[.,:]+$/, "").replace(/:\d{1,7}(?::\d{1,7})?$/, "").replace(/[.,:]+$/, "");
  while (s.startsWith("./")) s = s.slice(2);
  return s.replace(/\/{2,}/g, "/");
}

const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);

/** The files a text names, as written there, each once. Web addresses and packages (`https://…/a.html`) are no files. */
export function filesNamed(text, { max = 200 } = {}) {
  const out = new Set();
  for (const token of String(text ?? "").slice(0, MAX_TEXT).split(CUT)) {
    if (!token || token.length > MAX_NAME || token.includes("://")) continue;
    const name = cleanName(token);
    if (FILE.test(baseOf(name)) && !name.includes("..")) out.add(name);
    if (out.size >= max) break;
  }
  return [...out];
}

/** The words of a command that could be a file or a folder: for a command that deletes or moves a folder. */
export function pathWords(text, { max = 200 } = {}) {
  const out = new Set();
  for (const token of String(text ?? "").slice(0, MAX_TEXT).split(CUT)) {
    if (!token || token.length > MAX_NAME || token.startsWith("-") || token.includes("://")) continue;
    out.add(cleanName(token).replace(/\/+$/, ""));
    if (out.size >= max) break;
  }
  return [...out].filter(Boolean);
}

/**
 * Is the touched file the one a note names? `touched`: relative to the project (or a bare name in a command); `named`: as the note wrote it.
 * A named path matches that file at any depth above it (`src/a.mjs` is also `packages/x/src/a.mjs`); a bare name matches by its last part,
 * the names every folder has only at the top.
 */
export function sameFile(touched, named, { ignoreCase = false } = {}) {
  const [t, n] = ignoreCase ? [touched.toLowerCase(), named.toLowerCase()] : [touched, named];
  if (t === n) return true;
  const tb = baseOf(t);
  if (tb !== baseOf(n) || COMMON.test(tb)) return n.includes("/") && t.endsWith(`/${n}`);
  if (!n.includes("/") || !t.includes("/")) return true;
  return t.endsWith(`/${n}`) || n.endsWith(`/${t}`);
}

/** Does the named file lie in the folder `dir` (relative to the project)? */
export const inFolder = (dir, named) => Boolean(dir) && dir !== "." && named.startsWith(`${dir}/`);
