// Skill proposals are ad's: review recognises v1 and every older format, and leaves the
// file untouched (no accept to applied/, no reject delete) for ad's own review.

import "./arm-seams.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-review-skill-"));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST"]) delete process.env[k];

const ep = await import("../src/memory/episodic.mjs");
const { runInteractiveReview, SKILL_NOTE } = await import("../src/review.mjs");
const { parseProposal, renderSkillProposal, skillSha } = await import("../src/digest/skill-lesson.mjs");
const { markOwnFolder } = await import("../src/memory/projects.mjs");
const { TERMINAL } = await import("../testkit/memory-trust.mjs");

let handle;
before(async () => {
  handle = await ep.db();
});
after(() => {
  ep.closeDb();
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const SKILL = "---\nname: demo-skill\ndescription: Use when testing.\n---\n\n# demo-skill\n\nSteps.\n";
const FORMATS = {
  "v1 skill-update": renderSkillProposal({ skill: "demo-skill", base: skillSha("x"), body: SKILL, origin: "gepa" }),
  "v1 skill-lesson": renderSkillProposal({ kind: "skill-lesson", skill: "demo-skill", body: "Run it twice.", origin: "digest" }),
  "v1 damaged": renderSkillProposal({ skill: "demo-skill", base: skillSha("x"), body: SKILL, origin: "gepa" }).replace("Steps.", "Changed."),
  "/evolve inline": `${SKILL}\n<!-- evolve-metadata -->\nscore: 0.9\n`,
  "ad evolve winner": "# Proposed skill update — demo-skill\n\n## Winner body\n```markdown\n# demo-skill\n\nSteps.\n```\n",
  "gepa inline": "# Proposal\n\nWhy.\n\n## Proposed SKILL.md\n```markdown\n" + SKILL + "```\n",
};

test("every skill proposal format is recognised; a memory proposal and plain text are not", () => {
  for (const [name, text] of Object.entries(FORMATS)) {
    const p = parseProposal(text);
    assert.ok(p.legacy !== "unknown" || p.error, name);
  }
  assert.equal(parseProposal('<!-- agent-daemon:proposal {"kind":"memory-add","learning":1} -->\n# note\n').legacy, "unknown");
  assert.equal(parseProposal("# constitution-add\n\nsome text\n").legacy, "unknown");
});

test("review leaves each skill proposal queued: loop accept and reject, --accept and --reject", async () => {
  let n = 0;
  for (const [name, text] of Object.entries(FORMATS)) {
    for (const how of ["loop-a", "loop-r", "accept", "reject"]) {
      const dir = path.join(HOME, "work", `p${++n}`);
      fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
      fs.mkdirSync(path.join(dir, ".agent-daemon", "proposed"), { recursive: true });
      markOwnFolder(dir);
      const file = path.join(dir, ".agent-daemon", "proposed", "skill-demo.md");
      fs.writeFileSync(file, text);
      const out = [];
      const answer = how === "loop-r" ? "r" : "a";
      const opts = { cwd: dir, handle, keys: [ep.projectSlug(dir)], env: {}, isTTY: () => true, ancestry: TERMINAL, out: (l) => out.push(String(l)), io: { ask: async () => answer }, proposals: true };
      if (how === "accept") opts.accept = "skill-demo.md";
      if (how === "reject") opts.reject = "skill-demo.md";
      await runInteractiveReview(opts);
      assert.equal(fs.readFileSync(file, "utf8"), text, `${name} / ${how}: untouched`);
      assert.ok(!fs.existsSync(path.join(dir, ".agent-daemon", "applied")) || !fs.readdirSync(path.join(dir, ".agent-daemon", "applied")).length, `${name} / ${how}: nothing applied`);
      assert.ok(out.join("\n").includes(SKILL_NOTE), `${name} / ${how}: says it is ad's`);
    }
  }
});
