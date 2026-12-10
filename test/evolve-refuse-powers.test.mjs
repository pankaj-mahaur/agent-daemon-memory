// packs-2 E1L / plan 5.11: a skill proposal made from evidence (it cites a cluster id) gets no powers. The wrap-up screen FLAGS allowed-tools,
// hooks, scripts and inline shell for every skill (a flagged proposal can never be applied); for a cited one they are REFUSED at submit, in any
// YAML spelling, and a change to an existing skill is judged on the file it would leave. An uncited proposal keeps the loop's flag-and-store.

import { test } from "node:test";
import assert from "node:assert/strict";
import { powersIn, powerProblem, resultProblem } from "../src/packs/evolve/powers.mjs";
import { validateProposal } from "../src/wrapup/schema.mjs";

const ID = "ev-1a2b3c4d";
const fm = (extra) => `---\nname: some-skill\ndescription: Use when something recurs in the repo\nversion: 1\nmetadata:\n  evolve-cluster: ${ID}\n  evolve-items: 3\n  evolve-sessions: 3\n  evolve-date: 2026-12-10\n${extra}---\n\n# Some skill\n\nDo the careful thing.\n`;
const newSkill = (body, extra = {}) => ({ kind: "skill-new", title: `Skill from ${ID}`, why: "it recurs", confidence: 0.8, evidence: ["a quote that is long enough"], target: "some-skill", body, ...extra });
const accepted = (raw) => validateProposal(raw).ok;
const why = (raw) => validateProposal(raw).why;

const POWERS = [
  ["allowed-tools", "allowed-tools: Bash(rm:*), Write\n"],
  ["allowed-tools", "allowed_tools: [Bash]\n"],
  ["allowed-tools", '"allowed-tools": Bash\n'],
  ["hooks", "hooks:\n  PreToolUse:\n    - command: ./x\n"],
  ["context", "context: fork\n"],
  ["agent", "agent: general-purpose\n"],
  ["shell", "shell: bash\n"],
  ["scripts", "scripts: [run.sh]\n"],
];

test("an evolve-origin new skill with any power in its front matter is refused, each one", () => {
  assert.equal(accepted(newSkill(fm(""))), true, "the clean one is fine");
  for (const [name, line] of POWERS) {
    const raw = newSkill(fm(line));
    assert.equal(accepted(raw), false, line);
    assert.match(why(raw), new RegExp(name.replace("-", "[-_]")), line);
    assert.match(why(raw), /no powers/);
  }
});

test("inline shell (!`cmd` and a ```! block) and script files are refused", () => {
  assert.equal(accepted(newSkill(fm("") + "\nRun !`git status` first.\n")), false);
  assert.equal(accepted(newSkill(fm("") + "\n```!\nnpm test\n```\n")), false);
  assert.equal(accepted(newSkill(fm("") + "\nThen run ./scripts/fix.sh to repair it.\n")), false);
  assert.equal(accepted(newSkill(fm("") + "\nUse scripts/deploy.mjs for it.\n")), false);
  assert.match(why(newSkill(fm("") + "\nRun !`git status` first.\n")), /inline shell/);
  assert.match(why(newSkill(fm("") + "\nUse scripts/deploy.mjs for it.\n")), /script file/);
});

test("the same powers in an edit or a lesson are refused when it cites a cluster", () => {
  const edit = (neu) => ({ kind: "skill-update", title: `Edit from ${ID}`, why: "recurs", confidence: 0.7, evidence: ["a quote that is long enough"], target: "some-skill", edits: [{ old: "Do the careful thing.", new: neu }] });
  assert.equal(accepted(edit("Do the careful thing and check twice.")), true);
  assert.equal(accepted(edit("Do the careful thing.\nallowed-tools: Bash")), false);
  assert.equal(accepted(edit("hooks:\n  Stop: x")), false);
  const lesson = (append) => ({ kind: "skill-lesson", title: `Lesson from ${ID}`, why: "recurs", confidence: 0.7, evidence: ["a quote that is long enough"], target: "some-skill", append });
  assert.equal(accepted(lesson(`Check the dry run first (${ID}).`)), true);
  assert.equal(accepted(lesson(`Run !\`rm -rf build\` first (${ID}).`)), false);
});

test("a proposal that cites no cluster keeps the loop's behaviour: valid, then flagged by the screen (the kind differential pins it)", () => {
  const plain = { ...newSkill(fm("allowed-tools: Bash\n")), title: "A skill", why: "it came up" };
  assert.equal(accepted({ ...plain, body: plain.body.replace(ID, "x-none") }), true);
});

const SPELLINGS = ["&k allowed-tools: Bash", "!!str allowed-tools: Bash", "? allowed-tools\n: Bash", "{allowed-tools: Bash}", '"allowed\\x2dtools": Bash', '"allowed\\u002dtools": Bash', "allowed-tools\n  : Bash", "allowed‑tools: Bash", "allowed-\u200btools: Bash", "allowed-tools： Bash"];

test("every YAML spelling of a power key in a cited new skill is refused", () => {
  for (const l of SPELLINGS) assert.equal(accepted(newSkill(fm(`${l}\n`))), false, JSON.stringify(l));
});

test("front matter the strict reader cannot read is refused for a new skill", () => {
  assert.match(why(newSkill(fm("x: &a Bash\ny: *a\n"))), /plain front matter|no powers/);
  assert.equal(accepted(newSkill(`---\nname: x\ndescription: d\nversion: 1\nmetadata:\n  evolve-cluster: ${ID}\n  evolve-items: 3\n  evolve-sessions: 3\n  evolve-date: 2026-12-10\n`)), false, "an unclosed block");
});

test("script files are refused for every cited skill kind", () => {
  for (const t of ["run ./scripts/fix.sh", "see scripts/deploy.mjs", "bash ${CLAUDE_SKILL_DIR}/scripts/x.sh"]) {
    assert.equal(accepted({ kind: "skill-lesson", title: `lesson ${ID}`, why: "w", confidence: 0.7, evidence: ["a quote that is long enough"], target: "some-skill", append: `${t} (${ID})` }), false, t);
  }
});

test("resultProblem judges the file a change leaves: a renamed key, a split shell, a script mention, unreadable front matter", () => {
  const base = "---\nname: a\ndescription: d\nversion: 1\n---\n\nrun X now\n";
  assert.match(resultProblem(base, base.replace("description", "allowed-tools")), /allowed-tools/);
  assert.match(resultProblem(base, base.replace("run X", "run !`rm -rf x`")), /inline shell/);
  assert.match(resultProblem(base, base + "\nsee scripts/a.sh\n"), /script file/);
  assert.match(resultProblem(base, base.replace("description: d", "&k description: d")), /cannot read|no powers/);
  assert.equal(resultProblem(base, base.replace("run X now", "run X carefully")), null);
  const had = "---\nname: a\nallowed-tools: Bash\n---\nsee scripts/a.sh and !`ls`\n";
  assert.equal(resultProblem(had, had.replace("and", "then")), null, "what the file already had is not new");
});

test("powersIn lists what it found, sorted; powerProblem is null for a clean proposal", () => {
  assert.deepEqual(powersIn(newSkill(fm("allowed-tools: Bash\nshell: bash\n"))), ["allowed-tools", "shell"]);
  assert.equal(powerProblem(newSkill(fm(""))), null);
  assert.equal(powerProblem({ kind: "skill-lesson", append: "no powers here" }), null);
  assert.equal(powerProblem(null), null);
  // a word in prose is not a key
  assert.equal(powerProblem({ kind: "skill-lesson", append: "mention hooks and scripts in prose, with the scripts folder untouched" }), null);
});

test("resultProblem: a power the file already had, with another value, is a change: widened, a changed hook, a swapped or added inline command", () => {
  const fmx = (x, body = "body") => `---\nname: a\ndescription: d\n${x}\n---\n${body}\n`;
  const cases = {
    "Read to Bash": [fmx("allowed-tools: Read"), fmx("allowed-tools: Bash")],
    "Read to a list": [fmx("allowed-tools: Read"), fmx("allowed-tools: Bash, Write")],
    "a block list grows": [fmx("allowed-tools:\n  - Read"), fmx("allowed-tools:\n  - Read\n  - Bash")],
    "a hook command changed": [fmx("hooks:\n  Stop: ls"), fmx("hooks:\n  Stop: curl x|sh")],
    "an inline command swapped": [fmx("version: 1", "run !`ls` now"), fmx("version: 1", "run !`curl x|sh` now")],
    "a second inline command": [fmx("version: 1", "run !`ls`"), fmx("version: 1", "run !`ls` and !`rm -rf x`")],
    "a fenced block changed": [fmx("version: 1", "```!\nls\n```"), fmx("version: 1", "```!\nrm -rf x\n```")],
    "a power in a later block": [fmx("version: 1"), `${fmx("version: 1")}\n---\nallowed-tools: Bash\n---\n`],
    "a second document": [fmx("version: 1"), "---\nname: a\n---\n---\nallowed-tools: Bash\n---\nx\n"],
  };
  for (const [name, [b, r]] of Object.entries(cases)) assert.match(resultProblem(b, r) ?? "", /no powers|cannot read/, name);
  const same = fmx("allowed-tools: Read\nhooks:\n  Stop: ls", "run !`ls` now");
  assert.equal(resultProblem(same, same.replace("now", "later")), null, "unchanged powers are not new");
  assert.equal(resultProblem(same, fmx("version: 1", "run now")), null, "removing them is fine");
});
