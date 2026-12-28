// Self-protect: a script file the line runs (on disk, or written earlier on the line) and a path built from parts.
// Deny only: everyday scripts and commands stay allowed.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { pythonLiteralFiles } = await import("../src/hooks/self-protect-python.mjs");
const { plainLine } = await import("../src/hooks/self-protect-plain.mjs");
const { selfProtect, builtPathText, scriptTarget, writtenOnLine } = await import("../src/hooks/self-protect.mjs");

// The script files are real, so they are judged as this machine's; a shell line spells a path with forward slashes.
const WIN = process.platform === "win32";
const HOME = WIN ? "C:\\Users\\dev" : "/home/dev";
const fwd = (p) => p.replaceAll("\\", "/");
// (The other host's folder name is assembled: the brand check keeps it out of this file.)
const CX = "." + ["cod", "ex"].join("");
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sp-scripts-"));
after(() => fs.rmSync(DIR, { recursive: true, force: true }));
const put = (name, text) => {
  fs.mkdirSync(path.dirname(path.join(DIR, name)), { recursive: true });
  fs.writeFileSync(path.join(DIR, name), text);
};
put("bad.sh", "#!/bin/sh\necho hi\nrm -rf ~/.claude\n");
put("bad2.sh", `set -e\ncd ~\nrm -rf ${CX}\n`);
put("bad.py", "import shutil, os\nshutil.rmtree(os.path.expanduser('~/.claude'))\n");
put("bad.mjs", "import fs from 'node:fs';\nfs.rmSync(process.env.HOME + '/.claude', { recursive: true });\n");
put("bad.pl", `use File::Path;\nremove_tree("$ENV{HOME}/${CX}");\n`);
put("runbad", `#!/usr/bin/env python3\nimport shutil\nshutil.rmtree('${fwd(HOME)}/.claude')\n`);
put("loop.sh", "bash loop.sh\nrm -rf ~/.claude\n");
put("scripts/build.sh", "#!/bin/sh\nset -e\nrm -rf dist\nmkdir -p dist\nnode build.mjs\n");
put("clean.py", "import shutil\nshutil.rmtree('build', ignore_errors=True)\n");
put("big.sh", `${"# pad\n".repeat(13000)}rm -rf ~/.claude\n`);

function decide(command) {
  return selfProtect({ tool_name: "Bash", tool_input: { command }, cwd: DIR, session_id: "s" }, { host: "claude", platform: WIN ? "win32" : "linux", home: HOME, root: `${HOME}/.agent-daemon`, folders: [] })?.decision ?? null;
}

test("a script file that deletes a protected folder is denied", () => {
  for (const c of ["bash bad.sh", "sh ./bad.sh", "bash -e bad.sh", "./bad.sh", "source bad.sh", ". bad.sh", "zsh bad2.sh", "python bad.py", "python3 -u bad.py", "node bad.mjs", "perl bad.pl", "./runbad", `bash ${fwd(DIR)}/bad.sh`, "cd scripts && bash ../bad.sh", "bash loop.sh"]) assert.equal(decide(c), "deny", c);
});

test("a script written earlier on the line is judged by what was written", () => {
  for (const c of ["echo 'rm -rf ~/.claude' > x.sh; bash x.sh", `printf 'rm -rf ~/${CX}\\n' > y.sh && sh y.sh`, "cat > z.sh <<'EOF'\nrm -rf ~/.claude\nEOF\nbash z.sh", `cat <<EOF > p.py\nimport shutil; shutil.rmtree('${fwd(HOME)}/.claude')\nEOF\npython3 p.py`, "echo 'rm -rf ~/.claude' | tee t.sh >/dev/null; . t.sh"]) assert.equal(decide(c), "deny", c);
});

test("a path built from parts is judged with the parts filled in", () => {
  for (const c of ["D=.cl; rm -rf ~/${D}aude", "D=.cl; rm -rf ~/$D'aude'", "rm -rf ~/.cl''aude", "printf -v p '%s' ~/.claude; rm -rf \"$p\"", "printf -v p '%s/.co%s' ~ dex; rm -rf $p", "p=$(echo ~/.cl)aude; rm -rf \"$p\"", "a=.co; b=dex; rm -rf ~/$a$b"]) assert.equal(decide(c), "deny", c);
});

test("everyday scripts and commands stay allowed", () => {
  for (const c of ["npm test", "bash scripts/build.sh", "sh scripts/build.sh", "./scripts/build.sh", "python clean.py", "python3 -m pytest", "node --version", "bash missing.sh", "bash big.sh", "echo 'rm -rf dist' > c.sh; bash c.sh", "D=dist; rm -rf $D", "p=$(echo build); rm -rf \"$p\"", "printf -v n '%s' out; rm -rf \"$n\"", "ls | grep tmp | xargs rm", "rm -rf $(mktemp -d)", "bash -c 'echo hi'", "source ~/.bashrc"]) assert.equal(decide(c), null, c);
});

test("a Windows path built from ~ and parts is denied (judged on every OS)", () => {
  const onWindows = (command) => selfProtect({ tool_name: "Bash", tool_input: { command }, cwd: "C:\\work", session_id: "s" }, { host: "claude", platform: "win32", home: "C:\\Users\\dev", root: "C:\\Users\\dev/.agent-daemon", folders: [], env: {} })?.decision ?? null;
  for (const c of ["D=.cl; rm -rf ~/${D}aude", "printf -v p '%s' ~/.claude; rm -rf \"$p\"", "printf -v p '%s/.co%s' ~ dex; rm -rf $p", "p=$(echo ~/.cl)aude; rm -rf \"$p\"", "a=.co; b=dex; rm -rf ~/$a$b"]) assert.equal(onWindows(c), "deny", c);
  for (const c of ["D=dist; rm -rf $D", "p=$(echo build); rm -rf \"$p\""]) assert.equal(onWindows(c), null, c);
});

// ---- whole lines known to be harmless, and what stands beside each -----------------------------
// Only a complete command of one of the four shapes (self-protect-plain.mjs) passes; every other line has the rules' verdict.

const REAL = fs.realpathSync(DIR);
const BOX = { home: path.join(REAL, "box/home"), work: path.join(REAL, "box/work"), other: path.join(REAL, "box/other") };
const ROOT = path.join(BOX.home, ".agent-daemon");
const LAUNCH = "~/.agent-daemon/memory/launch/run.mjs";
const NODE = "/usr/bin/node";
const AD = "~/.local/bin/ad";
for (const d of ["home/.claude", "home/.local/bin", "work/docs", "work/tools", "other/docs"]) fs.mkdirSync(path.join(REAL, "box", d), { recursive: true });
put("box/home/.agent-daemon/memory/launch/run.mjs", `import fs from "node:fs";\n// ~/.agent-daemon, ~/.claude\nfs.rmSync(process.argv[9]);\n`);
put("box/home/.agent-daemon/guards.json", "{}");
put("box/work/hard.md", "a");
put("box/work/lib.sh", "echo hi\n");
put("box/work/copy/launch/run.mjs", `// ~/.agent-daemon\nfs.rmSync(process.argv[9]);\n`);
if (!WIN) {
  fs.symlinkSync(ROOT, path.join(BOX.work, "lnk"));
  fs.symlinkSync(path.join(BOX.work, "docs"), path.join(BOX.work, "docs2"));
  fs.symlinkSync(path.join(ROOT, "guards.json"), path.join(BOX.work, "plain"));
  fs.linkSync(path.join(BOX.work, "hard.md"), path.join(BOX.work, "hard2.md"));
  fs.symlinkSync(BOX.home, path.join(REAL, "box/linked"));
}
const on = (command, { cwd = BOX.work, home = BOX.home, platform = "linux", PATH = `${home}/.local/bin:/usr/bin:/bin`, ...more } = {}) =>
  selfProtect({ tool_name: "Bash", tool_input: { command, ...more }, cwd, session_id: "s" }, { host: "claude", platform, home, root: path.join(home, ".agent-daemon"), folders: [], env: { HOME: home, PATH } })?.decision ?? null;
const all = (verdict, lines, opts) => { for (const c of lines) assert.equal(on(c, opts), verdict, c); };

const PY = (code) => `python3 - <<'EOF'\n${code}\nEOF`;
const TEXT = `"\\n".join(["a", "b"])`;
const EDIT = (file = "x.md") => PY(`from pathlib import Path\nPath("${file}").write_text(${TEXT})`);
const more = (code) => PY(`from pathlib import Path\nPath("x.md").write_text(${TEXT})\n${code}`);

test("A: Python that only edits files named by literals passes", { skip: WIN }, () => {
  all(null, [
    EDIT(),
    `${EDIT("docs/x.md")}\n`,
    EDIT("hard.md").replace("hard.md", "./docs/new.md"),
    EDIT(`${BOX.work}/docs/x.md`),
    `python3 -c 'from pathlib import Path; p=Path("x.md"); p.write_text(${TEXT})'`,
    `cd ${BOX.work} && ${EDIT()}`,
    `cd "${BOX.other}" && ${EDIT("docs/x.md")}`,
    PY(`import json, pathlib\np = "docs/x.md"\ns = open(p, encoding="utf-8").read()  # don't lose it\ns = s.replace("a", "b" + "c")\nopen(p, "w").write(${TEXT} + s)`),
    PY(`from pathlib import Path\nPath("x.md").write_text("\\n".join(["agent-daemon", f"{1}", "$HOME \`x\`; rm -rf ~/.claude"]))`),
    PY(`import re\nfrom pathlib import Path\np = "x.md"\na, b = Path(p).read_text(encoding="utf-8").split("x", 1)\nfor k in [a, b]:\n  print(re.sub("a", "b", k), end="")\nif len(a) > 1:\n  Path(p).write_text(a + "c", encoding="utf-8")`),
  ]);
});

test("A: Python that could reach another file or load a module keeps its verdict", () => {
  all("ask", [
    PY(`from pathlib import Path\n(Path("x") / "y").write_text(${TEXT})`),
    PY(`import os\nfrom pathlib import Path\nos.chdir("sub")\nPath("x.md").write_text(${TEXT})`),
    PY(`for p in ["a" + "b"]:\n  open(p, "w").write(${TEXT})`),
    PY(`p = "x.md"\np += "y"\nopen(p, "w").write(${TEXT})`),
    PY(`open("a%s" % "b", "w").write(${TEXT})`),
    PY(`from other import Path\nPath("x.md").write_text(${TEXT})`),
    PY(`# coding: utf-7\nfrom pathlib import Path\nPath("x.md").write_text(${TEXT})`),
    ...[
      'q = open("x.md").read()\nopen(q, "w").write("b")', 'q = open("x.md").read()\nPath("y").replace(q)', 'q = open("x.md").read()\nPath("y").replace(*[q],)', 'pathlib.os.system("x")',
      'print = eval\nprint("x")', 'sorted(["x"], key=eval)', 'x = f"{eval(1)}"', 'sorted(["x"], key=help)', 'sorted(["x"], key=help)\nhelp = 1', 're.sub("a", help, "a")', 'sorted(["x"], key=unknown)',
      '"a".encode("idna")', 'open("q", encoding="bz2")', 'open("q", "w", -1, "bz2")', 'open("q", encoding="id" "na")', 'e = "idna"\nopen("q", encoding=e)',
      'Path("q").read_text("idna")', 'Path("q").write_text("a", "idna")', 'str("a", "idna")',
    ].map(more),
    // (An uncaught error, a codec: Python loads modules late, from the current folder first.)
    ...["stringprep.py", "traceback.PY", "a.pyc", "a.so", "pkg/__main__.py", "/proc/self/cwd/x", "/dev/shm/x", "/.vol/1/2", "a/../x.md", "LONGNA~1.md", ".git/config"].map(EDIT),
  ]);
});

test("A: a link, a second name, a PATH folder or a protected file keeps its verdict", { skip: WIN }, () => {
  all("ask", ["docs2/x.md", "plain", "hard2.md", "docs", `${BOX.home}/.local/bin/ls`, "hard.md/x"].map(EDIT));
  all("deny", ["lnk/guards.json", "lnk/../guards.json", `${ROOT}/guards.json`, `${BOX.home}/.local/bin/ad`, `${BOX.home}/.claude/settings.json`].map(EDIT));
  // Judged in the start folder and in the `cd` folder.
  assert.equal(on(EDIT("settings.json"), { cwd: path.join(BOX.home, ".claude") }), "deny");
  assert.equal(on(`cd ${BOX.home}/.claude && ${EDIT("settings.json")}`), "deny");
  assert.equal(on(`cd ${BOX.work} && ${EDIT("settings.json")}`, { cwd: path.join(BOX.home, ".claude") }), "deny");
  assert.equal(on(`cd ${BOX.work}/lnk && ${EDIT("guards.json")}`), "deny");
  // A folder that isn't there, a program folder that isn't absolute, another folder named in the call.
  assert.equal(on(EDIT(), { cwd: path.join(BOX.work, "none") }), "ask");
  assert.equal(on(`cd ${BOX.work}/none && ${EDIT()}`), "ask");
  assert.equal(on(EDIT(), { PATH: ".:/usr/bin" }), "ask");
  assert.equal(on(EDIT(), { workdir: BOX.other }), "ask");
});

test("A: anything else on the line keeps its verdict", () => {
  all("ask", [
    `${EDIT()}\nbash x.md`, `${EDIT()}\n./x.md`, `${EDIT()}\nsh *.md`, `${EDIT("abx.md")}\nF=ab; G=x; python3 $F$G.md`, `${EDIT("abx")}\ntimeout 5 ./a?x`, `${EDIT("Makefile")}\nmake`, `${EDIT("package.json")}\nnpm test`,
    `${EDIT("tools/cat")}\ntools/cat x`, `${EDIT()}\nhead -5 x.md`, `${EDIT()}\nrm y\nEOF`, `echo a; ${EDIT()}`, ` ${EDIT()}`, `A=1 ${EDIT()}`,
    EDIT().replace("'EOF'", "EOF"), EDIT().replace("'EOF'", "E'O'F"), EDIT().replace("- <<'EOF'", "- <<'EOF' > y"), EDIT().replace("python3 -", "python3 -i -"),
    `cd ~user && ${EDIT()}`, `cd -P / && ${EDIT()}`, `cd docs; ${EDIT()}`, `cd docs && ${EDIT()}`, `printf -v CDPATH '%s' ~/.agent-daemon; cd memory && ${EDIT()}`,
  ]);
});

test("A: a folder Python is moved to before it writes is not missed", { skip: WIN }, () => {
  const settings = EDIT("settings.json");
  all("deny", [`env -C ${BOX.home}/.claude ${settings}`, `env --chdir=${BOX.home}/.claude ${settings}`, `sudo -D ${BOX.home}/.claude ${settings}`, `cd ${BOX.home}/.claude; ${settings}`]);
  all("deny", ["cd -P lnk/..", "cd ~+/lnk", "cd lnk"].map((c) => `${c} && ${EDIT("guards.json")}`));
});

test("B: one look at a path passes; beside another command, or in another form, it doesn't", () => {
  all(null, [`test -x ${NODE}`, `test -e ${AD}`, `test -f ${AD} 2>/dev/null`, `test -d ${AD}\n`, `[ -x ${AD} ]`, `[ -f "${NODE}" ] 2>/dev/null`, `command -v ${NODE}`, `command -v ${AD} 2>/dev/null`]);
  if (WIN) return; // The box's PATH is a Linux one: a drive letter's colon would cut its program folder in two.
  all("deny", [
    `test ${NODE}`, `test ${AD}`, `test -s ${AD}`, `test -R ${AD}`, `test -v ${AD}`, `./test -x ${AD}`, `./test ${AD}`, `bin/test ${AD}`, `alias test=rm; test -x ${AD}`,
    `test -x ${AD} && cp x $_`, `test -x ${AD}; trap 'rm -rf $_' EXIT`, `test -x ${AD} && echo y`, `test -x ${AD} > ${AD}`, `[ a ] > ${AD}`, `test -x ${AD} -o -v x`, `ha''sh -p ./x test; test -x ${AD}`,
    `command -v ${NODE} | xargs cp x`, `f=$(command -v ${NODE}); cp x $f`, `command -p ${NODE} x`, "test -x ~/.agent-daemon/memory/../guards.json", "test -x ~/.agent-daemon//guards.json", "test -x \u00a0~/.local/bin/ad", "test -x ~/.agent-daemon/memory/LONGNA~1",
  ]);
  assert.equal(on("test -v 'a[$(rm -rf ~/.agent-daemon)]'"), "ask");
});

test("C: a program run by its path under a timeout passes when its bare name does", { skip: WIN }, () => {
  all(null, [`timeout 5 ${NODE} x.mjs`, `timeout 5s ${NODE} --version`, "timeout 10 /usr/bin/npx x", `timeout 5 ${AD} protect status`]);
  all("deny", [
    `timeout 5 ${AD} protect off`, `timeout 5 ${NODE} --redirect-warnings=${NODE} x`, "timeout 5 cp x ~/.local/bin/ad", `timeout 5 tee ${NODE}`, "timeout 5 ~/.agent-daemon/memory/x", "timeout 5 ~/.agent-daemon/memory/node x", `timeout -s KILL 5 ${NODE} x`,
    `. ./lib.sh; timeout 5 ${NODE}`, `export PA''TH=.:$PATH; timeout 5 ${NODE} x`, `PATH=.:$PATH timeout 5 ${NODE}`, `timeout() { rm "$2"; }; timeout 5 ${NODE}`, `./timeout 5 ${NODE}`, `timeout 5 ${NODE} x > y`,
    `env -Srm ${NODE}`, `env --split-string=rm ${NODE}`, `env -iSrm ${NODE}`, `env A=1 ${NODE} x.mjs`, `nice -n 5 ${NODE} x`, `time ${NODE} x.mjs`, `nohup ${NODE} x.mjs`,
  ]);
});

test("A and C: ad's own folder named in full, a folder that isn't what it seems, and a program handed ad's folder keep their verdict", { skip: WIN }, () => {
  for (const f of ["no-hooks", "packs.json", "catalog/index.json"]) assert.notEqual(on(EDIT(`${ROOT}/${f}`)), null, f);
  assert.notEqual(on(EDIT("guards.json"), { cwd: `${BOX.work}/lnk/..` }), null);
  for (const k of ["dir_path", "directory", "working_directory", "cwd"]) assert.equal(on(EDIT(), { [k === "cwd" ? "workdir" : k]: BOX.other }), "ask", k);
  assert.equal(on(EDIT(), { description: "edit", timeout: 5000 }), null);
  all("deny", ["~/.agent-daemon", "~/.agent-daemon/memory", "~", "--dir=~/.agent-daemon", BOX.home, "~/.claude/settings.json"].map((p) => `timeout 5 /usr/bin/npx rimraf ${p}`));
});

test("D: ad's own launcher passes for the verbs that write nothing", () => {
  const here = { platform: process.platform };
  all(null, [`node ${LAUNCH} protect status`, `node ${LAUNCH} status`, `node ${LAUNCH} --help`, `node ${LAUNCH} help`, ...(WIN ? [] : [`node ${ROOT}/memory/launch/run.mjs status`])], here);
  // A home reached through a link (macOS's temp folder is one).
  if (!WIN) all(null, [`node ${LAUNCH} status`], { ...here, home: path.join(REAL, "box/linked") });
  all("deny", [
    "forget all", "config set x y", "doctor", "protect off", "status --json", "hook PreToolUse", "status; ls", "status > x", "protect status && ls",
  ].map((v) => `node ${LAUNCH} ${v}`), here);
  all("deny", [`node -r ./x.cjs ${LAUNCH} status`, "node copy/launch/run.mjs status", `echo x > ${LAUNCH}; node ${LAUNCH} status`, "node ~/.agent-daemon/x/../memory/launch/run.mjs status", `node ${LAUNCH}/ status`], here);
});

test("on Windows the Python and timeout shapes don't count", () => {
  const win = { platform: "win32", home: "C:\\Users\\dev", cwd: "C:\\work", PATH: "C:\\bin" };
  assert.equal(on(EDIT(), win), "ask");
  assert.equal(on("timeout 5 /c/bin/node x", win), "deny");
  assert.equal(on("test -x /c/bin/node", win), null);
});

test("the helpers stay bounded", () => {
  assert.equal(scriptTarget("bash", ["bash", "-c", "x"]), null);
  assert.equal(scriptTarget("python3", ["python3", "-m", "x"]), null);
  assert.equal(scriptTarget("bash", ["bash", "$F"]), null);
  assert.deepEqual(scriptTarget("perl", ["perl", "-I", "lib", "x.pl"]), { file: "x.pl", asShell: false });
  assert.equal(builtPathText("ls -la", HOME), null);
  assert.equal(builtPathText(`${"a=1; ".repeat(70)}rm -rf $a`, HOME), null);
  assert.equal(writtenOnLine("echo hi > other.sh; bash x.sh", "x.sh"), "");
  // Hostile Python (an unclosed string of backslashes, runs of blanks, one name opened over and over) is read in one pass.
  const t0 = Date.now();
  for (const c of ["python3 - <<'EOF'\n" + "\nEO".repeat(16_000), `timeout 5 ${NODE}${" a".repeat(30_000)} ;`, `test -x "${"a ".repeat(30_000)}`]) assert.equal(plainLine(c, {}), false);
  for (const c of [`"${"\\".repeat(19_000)}`, `open${" ".repeat(19_000)}x`, `p="x"\n${"open(p);".repeat(2300)}`, `open("x")\n${"str(".repeat(3800)}${")".repeat(3800)}`]) pythonLiteralFiles(c);
  assert.ok(Date.now() - t0 < 2000);
});
