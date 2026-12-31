// The files a tool call opens, changes, moves or deletes, as paths from the top of the project (file-notes.mjs). A shell line is read with the
// rules' parser (rules/shell.mjs): chains, quotes, `cd`, `sh -c`; the text of a heredoc or a message is no file. What it can't tell (a
// variable, a pattern, a path built at run time) is left out. Nothing is run; the only look at the disk is the project folder's real path.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const FILE_TOOLS = Object.freeze(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"]);
export const SHELL_TOOLS = Object.freeze(["Bash", "PowerShell"]);
const MAX_COMMAND = 20_000;
const MAX_WORDS = 400;
const MAX_PATH = 4096;
const TAKES_AWAY = /^(?:rm|rmdir|unlink|shred|trash|trash-put|rimraf|del|erase|rd|remove-item|ri|mv|move|move-item|mi)$/;
const MOVES = /^(?:mv|move|move-item|mi)$/;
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

/** The project's folder as paths in this process's calls and notes may spell it: as given, its real path, and from `~`. */
export function projectTops(dir, { platform = process.platform, home = os.homedir() } = {}) {
  const at = { win: platform === "win32", home };
  const tops = [];
  const add = (p) => p && !tops.includes(p) && tops.push(p);
  add(fullPath(dir, null, at));
  if (!tops.length) return tops;
  try {
    add(fullPath(fs.realpathSync.native(dir), null, at));
  } catch {
    // a folder that is gone: its path as given
  }
  const h = home && fullPath(home, null, at);
  for (const t of [...tops]) if (h && t.startsWith(`${h}/`)) add(`~${t.slice(h.length)}`);
  return tops;
}

/** Windows and macOS don't tell `Src` from `src`. */
export const foldsCase = (platform = process.platform) => platform === "win32" || platform === "darwin";

/** The folder a program is told to work in (`git -C web`, `npm --prefix web`, `make -C web`), and its other arguments. */
function runsIn(name, args, from, at) {
  const flag = name === "git" || name === "make" ? /^-C$/ : /^(?:npm|pnpm|yarn|bun)$/.test(name) ? /^(?:--prefix|--cwd|--dir|-C)$/ : null;
  if (!flag) return { args, from };
  const out = [];
  let here = from;
  for (let i = 0; i < args.length; i++) {
    if (flag.test(args[i])) here = fullPath(args[++i] ?? null, here, at);
    else out.push(args[i]);
  }
  return { args: out, from: here };
}

/** What a command deletes or moves away: not the place it moves to. */
function takenAway(name, args) {
  let verb = name;
  let rest = args;
  if (name === "git") {
    const i = args.findIndex((w, k) => !w.startsWith("-") && args[k - 1] !== "-c");
    verb = /^(?:rm|mv)$/.test(args[i] ?? "") ? args[i] : "";
    rest = args.slice(i + 1);
  }
  if (!TAKES_AWAY.test(verb)) return [];
  if (!MOVES.test(verb)) return rest.filter((w) => !w.startsWith("-"));
  const to = rest.findIndex((w) => /^(?:-t|--target-directory|-destination)$/i.test(w));
  const from = rest.filter((w, i) => !w.startsWith("-") && (to < 0 || i !== to + 1));
  return to < 0 && !rest.some((w) => w.startsWith("--target-directory=")) ? from.slice(0, -1) : from;
}

/**
 * → { files, folders }: paths from the top of the project `dir`; `folders` only what a command deletes or moves away. At most 400 words of a
 * command are looked at.
 * `mentions(text)`: is it worth reading this command (it holds a name we know)? A command that takes something away always is.
 */
export async function touchedFiles(input, { dir, mentions = () => true, platform = process.platform, home = null } = {}) {
  const none = { files: [], folders: [] };
  const tool = String(input?.tool_name ?? "");
  const args = input?.tool_input ?? {};
  const win = platform === "win32";
  const fold = (s) => (foldsCase(platform) ? s.toLowerCase() : s);
  const at = { win, home };
  const tops = projectTops(dir, { platform, home });
  if (!tops.length) return none;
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
  const add = (word, from, git = false) => {
    if (++words > MAX_WORDS) return;
    // `--file=src/a.mjs`; `src/a.mjs:12`, `test/a.py::test_b`; `HEAD:src/a.mjs` for git. Any other colon is another machine or an address.
    for (let w of new Set([word, word.slice(word.indexOf("=") + 1)])) {
      w = w.replace(/(?:::.*|:\d{1,7}(?::\d{1,7})?)$/, "");
      if (git && !/^[A-Za-z]:[\\/]/.test(w)) w = w.slice(w.lastIndexOf(":") + 1);
      if (!w || w.startsWith("-") || w.slice(win && /^[A-Za-z]:/.test(w) ? 2 : 0).includes(":")) continue;
      files.add(inside(fullPath(w, from, at)));
    }
  };
  // The list of a `for` loop is no command of its own. Read only where nothing changes the folder and no heredoc could hold the words.
  if (!/<<|\b(?:cd|pushd|chdir)\b/.test(text)) for (const m of text.matchAll(/\bfor\s+\w{1,40}\s+in\s([^;\n]{1,4000})/g)) for (const w of m[1].split(/\s+/)) add(w.replace(/^(["'])(.*)\1$/, "$2"), cwd);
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
    const { args: own, from: here } = runsIn(name, rest, from, at);
    for (const w of own) add(w, here, name === "git");
    for (const r of c.redirects ?? []) if (typeof r?.target === "string") add(r.target, from);
    for (const w of takenAway(name, own)) folders.add(inside(fullPath(w, here, at)));
  }
  return { files: list(files), folders: list(folders) };
}
