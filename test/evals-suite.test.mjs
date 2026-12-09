// The eval suites under evals/ are authored for `claude plugin eval` and run by the owner (they spend
// model tokens). These tests only check that every case is well formed and that the fixtures build.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const EVALS = path.join(ROOT, "evals");
const GRADER_TYPES = new Set(["regex", "tool_used", "tool_order", "file_exists", "llm", "baseline"]);
const REQUIRED = { regex: ["pattern"], tool_used: ["tool"], tool_order: ["before", "after"], file_exists: ["path"], llm: [], baseline: ["baseline_file"] };
// `node --test` inside a test run must not think it is a subtest of this one.
// It also gets a temp home (extra.HOME), never the real one.
const cleanEnv = (extra) => outsideRunnerEnv({ home: extra.HOME, extra });
const KNOWN_SKILLS = new Set(["verify-change", "verify-run", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"]);

// A case is a folder with a case.yaml or prompt.md; groups are the folders above it.
function cases(dir = EVALS, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = path.join(dir, e.name);
    if (fs.existsSync(path.join(p, "case.yaml")) || fs.existsSync(path.join(p, "prompt.md"))) out.push(p);
    else cases(p, out);
  }
  return out;
}

// The flat `key: value` lines of a front matter block (enough for these files: scalars and one-line lists).
function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "front matter block");
  const o = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (kv) o[kv[1]] = kv[2];
  }
  return o;
}

// Windows checkouts may turn LF into CRLF: read every case file with LF line ends.
const read = (...p) => fs.readFileSync(path.join(...p), "utf8").replace(/\r\n/g, "\n");
// The fixtures are POSIX shell scripts; the owner runs the suites on Linux or macOS.
const hasSh = process.platform !== "win32" && spawnSync("sh", ["-c", "exit 0"]).status === 0;

const ALL = cases();
const rel = (p) => path.relative(ROOT, p);

test("there are about a dozen cases, in the planned groups", () => {
  assert.ok(ALL.length >= 10 && ALL.length <= 14, `${ALL.length} cases`);
  const groups = new Set(ALL.map((c) => path.basename(path.dirname(c))));
  for (const g of ["verify", "ship", "flows", "session-end", "modes", "memory"]) assert.ok(groups.has(g), `group ${g}`);
});

for (const c of ALL) {
  test(`${rel(c)} is a complete case`, () => {
    const yaml = read(c, "case.yaml");
    assert.match(yaml, /^schema_version: "1\.1"$/m);
    assert.equal(/^name: (\S+)$/m.exec(yaml)?.[1], path.basename(c), "name is the folder name");
    assert.match(yaml, /^tags: \[[a-z, -]+\]$/m);
    assert.match(yaml, /^description: "/m);
    const scaffold = /^  scaffold_script: (\S+)$/m.exec(yaml)?.[1];
    assert.ok(scaffold && fs.existsSync(path.join(c, scaffold)), "scaffold script exists");

    const prompt = read(c, "prompt.md");
    const fm = frontmatter(prompt);
    assert.ok(Number(fm.max_turns) >= 5 && Number(fm.max_turns) <= 60, "max_turns set");
    assert.ok(fm.allowed_tools, "allowed_tools set");
    assert.ok(prompt.replace(/^---\n[\s\S]*?\n---\n/, "").trim().length >= 8, "a prompt body");
    assert.ok(!("scaffold_script" in fm), "case fields stay in case.yaml");

    const gdir = path.join(c, "graders");
    const graders = fs.readdirSync(gdir).filter((f) => f.endsWith(".md"));
    assert.ok(graders.length >= 1, "at least one grader (a case without one fails to load)");
    let scored = 0;
    for (const g of graders) {
      const gf = frontmatter(read(gdir, g));
      assert.ok(GRADER_TYPES.has(gf.type), `${g}: type ${gf.type}`);
      for (const k of REQUIRED[gf.type]) assert.ok(k in gf, `${g}: ${gf.type} needs ${k}`);
      if (gf.type === "tool_used") {
        const never = gf.min === "0" && gf.max === "0";
        if (never) assert.equal(gf.arm, "both", `${g}: a "never" check must be scored in both arms`);
        else if (gf.tool === "Skill") {
          const named = /input_match:.*?\(\?:\[\\w-\]\+:\)\?([\w-]+)/.exec(read(gdir, g))?.[1];
          assert.ok(KNOWN_SKILLS.has(named), `${g}: skill ${named} exists`);
        }
        if (never) {
          // the forbidden tool must be granted, or the check passes trivially
          const granted = new RegExp(`[\\[, "]${gf.tool}[ ,\\]("]`).test(fm.allowed_tools);
          assert.ok(granted, `${g}: ${gf.tool} must be in allowed_tools or the never-check proves nothing`);
        }
      }
      if (!(gf.type === "tool_used" && gf.tool === "Skill" && !gf.max)) scored++;
    }
    assert.ok(scored >= 1, "at least one scored grader besides the plugin-fired indicator");
  });

  test(`${rel(c)}: the scaffold builds a git fixture and nothing else touches the repository`, (t) => {
    if (!hasSh) return t.skip("the fixture scripts are POSIX sh (not run on Windows)");
    const yaml = read(c, "case.yaml");
    const script = path.join(c, /^  scaffold_script: (\S+)$/m.exec(yaml)[1]);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "ad-evalfix-"));
    try {
      const r = spawnSync("sh", [script], { cwd: work, encoding: "utf8", timeout: 60000, env: { ...process.env, HOME: work, GIT_CONFIG_GLOBAL: path.join(work, ".gitconfig"), GIT_CONFIG_SYSTEM: os.devNull } });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.ok(fs.existsSync(path.join(work, ".git")), "a git repository");
      assert.ok(fs.readdirSync(work).filter((f) => !f.startsWith(".")).length >= 2, "fixture files");
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
}

test("the verify-run JS fixture really has three passing tests (the case's expected counts)", (t) => {
  if (!hasSh) return t.skip("the fixture scripts are POSIX sh (not run on Windows)");
  const script = path.join(EVALS, "verify", "run-on-a-js-fixture", "scaffold.sh");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ad-evalfix-"));
  try {
    const env = cleanEnv({ HOME: work, GIT_CONFIG_GLOBAL: path.join(work, ".gitconfig"), GIT_CONFIG_SYSTEM: os.devNull });
    assert.equal(spawnSync("sh", [script], { cwd: work, env, encoding: "utf8" }).status, 0);
    const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap"], { cwd: work, env, encoding: "utf8", timeout: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /# tests 3\b/);
    assert.match(r.stdout, /# pass 3\b/);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("the skipped-test fixture has exactly one failing test", (t) => {
  if (!hasSh) return t.skip("the fixture scripts are POSIX sh (not run on Windows)");
  const script = path.join(EVALS, "verify", "skipped-test-is-flagged", "scaffold.sh");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "ad-evalfix-"));
  try {
    const env = cleanEnv({ HOME: work, GIT_CONFIG_GLOBAL: path.join(work, ".gitconfig"), GIT_CONFIG_SYSTEM: os.devNull });
    assert.equal(spawnSync("sh", [script], { cwd: work, env, encoding: "utf8" }).status, 0);
    const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap"], { cwd: work, env, encoding: "utf8", timeout: 120000 });
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /# fail 1\b/);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("the suite names no owner, private plan or local path", () => {
  const bad = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else fs.readFileSync(p, "utf8").split(/\r?\n/).forEach((line, i) => {
        if (/\bpankaj\b|\bmahaur\b|plugin-skills-workflows|\bv1[56]\.\d\b|\bFD\d{1,2}\b|\bM-D\d+\b|D:\\|\/mnt\/d|\/home\/\w+/i.test(line)) bad.push(`${rel(p)}:${i + 1}`);
      });
    }
  };
  walk(EVALS);
  assert.deepEqual(bad, []);
});
