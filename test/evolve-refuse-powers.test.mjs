// packs-2 E1L / plan 5.11: a skill made from local evidence (a proposal that cites a cluster id) gets no powers. The wrap-up screen FLAGS
// allowed-tools, hooks, scripts and inline shell for every skill; for an evolve-origin one they are REFUSED at validation. A proposal that
// cites no cluster is the loop's ordinary one: this check does not touch it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { powersIn, powerProblem } from "../src/packs/evolve/powers.mjs";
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

test("a proposal that cites no cluster is the ordinary one: the evolve check leaves it to the screen's flags", () => {
  const plain = { ...newSkill(fm("allowed-tools: Bash\n")), title: "A skill", why: "it came up" };
  const plainBody = plain.body.replace(ID, "x-none");
  assert.equal(accepted({ ...plain, body: plainBody }), true, "valid shape: the existing screen flags the power for the review, as before");
});

test("powersIn lists what it found, sorted; powerProblem is null for a clean proposal", () => {
  assert.deepEqual(powersIn(newSkill(fm("allowed-tools: Bash\nshell: bash\n"))), ["allowed-tools", "shell"]);
  assert.equal(powerProblem(newSkill(fm(""))), null);
  assert.equal(powerProblem({ kind: "skill-lesson", append: "no powers here" }), null);
  assert.equal(powerProblem(null), null);
  // a word in prose is not a key
  assert.equal(powerProblem({ kind: "skill-lesson", append: "mention hooks and scripts in prose, with the scripts folder untouched" }), null);
});
