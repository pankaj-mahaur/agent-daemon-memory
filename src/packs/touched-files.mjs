// The files a tool call opens, changes, moves or deletes, as paths from the top of the project (file-notes.mjs). A shell line is read with the
// rules' parser (rules/shell.mjs): chains, quotes, `cd`, `sh -c`; the text of a heredoc or a message is no file. What it can't tell (a
// variable, a pattern, a path built at run time) is left out. Nothing is run; the only look at the disk is the project folder's real path.

import fs from "node:fs";
import path from "node:path";

export const FILE_TOOLS = Object.freeze(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"]);
export const SHELL_TOOLS = Object.freeze(["Bash", "PowerShell"]);
const MAX_COMMAND = 20_000;
const MAX_WORDS = 400;
const MAX_PATH = 4096;
const TAKES_AWAY = /^(?:rm|rmdir|unlink|shred|trash|trash-put|rimraf|del|erase|rd|remove-item|ri|mv|move|move-item|mi)$/;
const CD = /^(?:cd|chdir|pushd|set-location|sl|push-location)$/;
const UNKNOWN = /[*?$`{}\n]/;

/** A full path with forward slashes, or null: `p` seen from the folder `from` (null when that is not known). */
function fullPath(p, from, { win, home }) {
  if (typeof p !== "string" || !p || p.length > MAX_PATH || UNKNOWN.test(p)) return null;
  let s = win ? p.replaceAll("\\", "/") : p;
  if (home && /^~(?:\/|$)/.test(s)) s = home.replaceAll("\\", "/") + s.slice(1);
  // Git Bash writes C:\work as /c/work.
  if (win) s = s.replace(/^\/([A-Za-z])(?=\/|$)/, "$1:");
  if (!s.startsWith("/") && !/^[A-Za-z]:(?:\/|$)/.test(s)) {
    if (!from) return null;
    s = `${from}/${s}`;
  }
  return path.posix.normalize(s).replace(/(.)\/$/, "$1");
}

/**
 * → { files, folders }: paths from the top of the project `dir`; `folders` only what a command deletes or moves.
 * `mentions(text)`: is it worth reading this command (it holds a name we know)? A command that takes something away always is.
 */
export async function touchedFiles(input, { dir, mentions = () => true, platform = process.platform, home = null } = {}) {
  const none = { files: [], folders: [] };
  const tool = String(input?.tool_name ?? "");
  const args = input?.tool_input ?? {};
  const win = platform === "win32";
  const fold = (s) => (win || platform === "darwin" ? s.toLowerCase() : s);
  const at = { win, home };
  const tops = [fullPath(dir, null, at)];
  if (!tops[0]) return none;
  try {
    const real = fullPath(fs.realpathSync.native(dir), null, at);
    if (real && real !== tops[0]) tops.push(real);
  } catch {
    // a folder that is gone: its path as given
  }
  const inside = (p) => {
    for (const top of tops) if (p && fold(p).startsWith(`${fold(top)}/`)) return p.slice(top.length + 1);
    return null;
  };
  const list = (set) => [...set].filter(Boolean);
  const cwd = fullPath(typeof input?.cwd === "string" ? input.cwd : dir, null, at) ?? tops[0];
  if (FILE_TOOLS.includes(tool)) return { files: list(new Set([inside(fullPath(args.file_path ?? args.notebook_path, cwd, at))])), folders: [] };
  if (!SHELL_TOOLS.includes(tool) || typeof args.command !== "string") return none;
  const text = args.command.slice(0, MAX_COMMAND);
  if (!mentions(text) && !/\b(?:rm|rmdir|unlink|shred|trash|rimraf|del|erase|rd|ri|mv|mi|move|remove-item|move-item)\b/i.test(text)) return none;

  const { commandsIn, programName } = await import("../rules/shell.mjs");
  const files = new Set();
  const folders = new Set();
  const cwds = new Map([["0", cwd]]);
  let words = 0;
  const add = (word, from) => {
    if (++words > MAX_WORDS) return;
    // `--file=src/a.mjs`, `HEAD:src/a.mjs`
    for (const w of new Set([word, word.slice(word.indexOf("=") + 1), win ? word : word.slice(word.lastIndexOf(":") + 1)])) if (w && !w.startsWith("-")) files.add(inside(fullPath(w, from, at)));
  };
  // The list of a `for` loop is no command of its own.
  for (const m of text.matchAll(/\bfor\s+\w{1,40}\s+in\s([^;\n]{1,4000})/g)) for (const w of m[1].split(/\s+/)) add(w.replace(/^(["'])(.*)\1$/, "$2"), cwd);
  for (const c of commandsIn(text, { dialect: tool === "PowerShell" ? "powershell" : "bash", os: win ? "windows" : "linux" })) {
    const scope = c.scope ?? "0";
    if (!cwds.has(scope)) {
      let up = scope;
      while (up.includes(".") && !cwds.has(up)) up = up.slice(0, up.lastIndexOf("."));
      cwds.set(scope, cwds.get(up) ?? null);
    }
    const from = cwds.get(scope);
    const [first, ...rest] = c.argv ?? [];
    const name = first ? programName(first).toLowerCase() : "";
    if (CD.test(name)) {
      cwds.set(scope, fullPath(rest.find((w) => !w.startsWith("-")) ?? null, from, at));
      continue;
    }
    for (const w of rest) add(w, from);
    for (const r of c.redirects ?? []) if (typeof r?.target === "string") add(r.target, from);
    const gone = TAKES_AWAY.test(name) ? rest : name === "git" && /^(?:rm|mv)$/.test(rest.find((w) => !w.startsWith("-")) ?? "") ? rest.slice(rest.findIndex((w) => !w.startsWith("-")) + 1) : [];
    for (const w of gone) if (!w.startsWith("-")) folders.add(inside(fullPath(w, from, at)));
  }
  return { files: list(files), folders: list(folders) };
}
