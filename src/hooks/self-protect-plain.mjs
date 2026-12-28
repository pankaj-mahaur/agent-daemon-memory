// Whole command lines known to be harmless though the check's rules would stop them. One early decision, apart from the
// rules: the complete text has one of four shapes, or this says nothing and the rules judge the line as always.
// Never extend a shape to a command beside others on a line: what stands next to it can turn it into something else
// (a folder or a name moved, a file written and then run, a program put in another's place).
//
//   A  [cd <folder> && ] python3 - <<'TAG' … TAG   or   python3 -c '…'   that only opens ordinary files named by literals
//   B  test -x|-e|-f|-d <path>   [ -x <path> ]   command -v <path>   (at most 2>/dev/null after it)
//   C  timeout <time> <node|npx|ad in a PATH folder> <args>, when the same line with the bare name passes the rules
//   D  node <root>/memory/launch/run.mjs <a verb that writes nothing>

import fs from "node:fs";
import { hostFile, inAdState, judgeFileTool, judgeReadTool, namesAdState, pathOf, stateRule } from "./self-protect-state.mjs";
import { pythonLiteralFiles } from "./self-protect-python.mjs";

// One word the shell changes in no way: plain characters, or the same (and blanks) quoted as a whole. Only `~/` may start it.
const CHARS = "\\w./@+:,=-";
const QUOTED = `"[\\w./][ ${CHARS}]*"|'[\\w./][ ${CHARS}]*'`;
const WORD = `(?:(?:~/)?[\\w./][${CHARS}]*|${QUOTED})`;
const FOLDER = `(?:/[${CHARS}]*|"/[ ${CHARS}]*"|'/[ ${CHARS}]*')`;
const line = (source) => new RegExp(`^${source}\\n?$`);
const PYTHON = line(`(?:cd +(${FOLDER}) +&& +)?python3 +(?:-c +'([^']*)'|- +<<'(\\w+)'\\n([\\s\\S]*)\\n\\3)`);
const LOOKS = line(`(?:test +-[xefd] +(${WORD})|\\[ +-[xefd] +(${WORD}) +\\]|command +-v +(${WORD}))(?: +2>/dev/null)?`);
const TIMEOUT = line(`(timeout +\\d+[smhd]?) +((?:~/|/)[${CHARS}]*/(node|npx|ad))((?: +(?:-[${CHARS}]*|${WORD}))*) *`);
// `doctor` is not here: it opens the store for writing (schema, migrations) and starts the servers the hosts would.
const LAUNCHER = line(`node +(${WORD}) +(?:protect +status|status|--help|help)`);

// Paths whose name doesn't tell where they lead: a `..`, an empty or `.` part inside, an 8.3 short name, the system's other ways to reach a file.
const ODD = /(?:^|\/)\.\.(?:\/|$)|\/\.?\/|~\d|^\/(?:\.vol|proc|dev|sys|run|system|mnt\/wslg?)(?:\/|$)/i;
const odd = (p) => ODD.test(p);
const FILE = new RegExp(`^[ ${CHARS}]+$`);
const MAX_FILES = 16;
const bare = (word) => word.replace(/^(["'])(.*)\1$/, "$2");
const lower = (x) => x.toLowerCase();

/** Is this an ordinary file (or none yet), reached through no link below `base` (from the root down when it lies elsewhere)? Throws when that can't be read. */
function ordinaryFile(p, base) {
  const inside = p.startsWith(`${base}/`);
  let cur = inside ? base : "";
  const names = p.slice(cur.length + 1).split("/");
  for (const [i, name] of names.entries()) {
    cur += `/${name}`;
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch (e) {
      if (e?.code === "ENOENT") return true;
      throw e;
    }
    // (A second hard link is another name of the file: which one, nothing tells.)
    if (i < names.length - 1 ? !st.isDirectory() : !st.isFile() || st.nlink !== 1) return false;
  }
  return true;
}

/** A: does the Python code only open ordinary, unprotected files, from the start folder and from the `cd` folder? */
function plainPython(m, text, { state, cwd, env, ask }) {
  if (state.windows || /[\0-\x08\x0b-\x1f\x7f]/.test(text)) return false;
  const [, folder, inline, tag, heredoc] = m;
  // (A line that is the tag ends the heredoc there: the shell runs what follows.)
  if (tag && heredoc.split("\n").includes(tag)) return false;
  const files = [...new Set(pythonLiteralFiles(inline ?? heredoc) ?? [])];
  if (!files.length || files.length > MAX_FILES || files.some((f) => !FILE.test(f) || odd(f) || f.endsWith("/"))) return false;
  const { pm } = state;
  const start = typeof cwd === "string" && pm.isAbsolute(cwd) ? pm.resolve(cwd) : null;
  const to = folder ? bare(folder) : start;
  if (!start || odd(cwd) || odd(start) || odd(to)) return false;
  const folders = [...new Set([start, pm.resolve(to)])];
  if (folders.some((d) => !fs.statSync(d).isDirectory() || inAdState(d, state))) return false;
  // A PATH entry that isn't absolute makes every folder one that programs run from.
  const PATH = String(env.PATH ?? "");
  if (PATH && PATH.split(":").some((d) => !pm.isAbsolute(d))) return false;
  const real = state.realpath(start);
  const paths = new Set();
  for (const f of files) {
    for (const d of folders) {
      const p = pm.resolve(d, f);
      if (odd(p) || inAdState(pm.dirname(p), state) || !ordinaryFile(p, start)) return false;
      paths.add(p);
      if (p.startsWith(`${start}/`)) paths.add(pm.join(real, p.slice(start.length)));
    }
  }
  const all = [...paths];
  if (all.some((p) => /\/\.git(?:\/|$)/i.test(p) || !FILE.test(p))) return false;
  const programs = state.pathDirs.flatMap((d) => [d, fs.existsSync(d) ? state.realpath(d) : d]).map((d) => `${lower(pm.resolve(d)).replace(/\/$/, "")}/`);
  if (all.some((p) => programs.some((d) => lower(p).startsWith(d)))) return false;
  // Would the rules let the same files be written with a plain text? Asked as names are, and as a disk that ignores case has them.
  const code = `python3 -c '${all.map((p) => `open("${p}", "w").write("x")`).join("; ")}'`;
  return [state, { ...state, fold: lower, sensitiveCache: new Map() }].every(
    (s) => !all.some((p) => hostFile(p, s) || judgeReadTool("read", { file_path: p }, s, start)) && !judgeFileTool(all, s, start) && !ask(code, s),
  );
}

/** C: a program ad's rules know, named by its path in a PATH folder: the line passes when the bare name does, with and without the timeout. */
function plainTimeout([, timeout, word, name, args], { state, cwd, ask }) {
  if (state.windows || odd(word)) return false;
  const p = pathOf(word, state, cwd)?.path;
  if (!p || stateRule(p, state) || !state.pathDirs.some((d) => state.pm.resolve(d) === state.pm.dirname(p))) return false;
  // The program may do anything to a path it is given: none may be, hold or lie in ad's state or a host's files.
  const holds = (a) => state.roots.some((r) => state.fold(`${r}/`).startsWith(state.fold(a.replace(/\/?$/, "/"))));
  const given = (args.match(new RegExp(WORD, "g")) ?? []).flatMap((w) => [w, w.slice(w.indexOf("=") + 1)]).map((w) => pathOf(bare(w), state, cwd)?.path);
  if (namesAdState(args, state) || given.some((a) => a && (holds(a) || inAdState(a, state) || hostFile(a, state)))) return false;
  return !ask(`${name}${args}`, state) && !ask(`${timeout} ${name}${args}`, state);
}

/** D: is this ad's own launcher, in ad's root and not a link to elsewhere? (Writes to it are denied, so its text is ad's.) */
function ownLauncher(word, { state, cwd }) {
  if (odd(bare(word)) || !bare(word).endsWith("/run.mjs")) return false;
  const p = pathOf(bare(word), state, cwd)?.path;
  const same = (a, b) => state.fold(a) === state.fold(b);
  const launcher = (root) => state.pm.join(root, "memory", "launch", "run.mjs");
  return Boolean(p) && state.roots.some((r) => same(p, launcher(r)) && same(state.realpath(p), launcher(state.realpath(r))));
}

/**
 * Is the complete command one of the four shapes? `ask(text, state)` is the rules' own verdict on another line.
 * Anything that can't be read or fails: no.
 */
export function plainLine(text, on) {
  try {
    let m;
    if (/^(?:cd|python3) /.test(text)) return Boolean((m = PYTHON.exec(text))) && plainPython(m, text, on);
    if (/^(?:test|\[|command) /.test(text)) return Boolean((m = LOOKS.exec(text))) && !odd(bare(m[1] ?? m[2] ?? m[3]));
    if (/^timeout /.test(text)) return Boolean((m = TIMEOUT.exec(text))) && plainTimeout(m, on);
    if (/^node /.test(text)) return Boolean((m = LAUNCHER.exec(text))) && ownLauncher(m[1], on);
  } catch {
    // no exemption
  }
  return false;
}
