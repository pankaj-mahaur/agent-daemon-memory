// PL2: the review's cost, measured from what it ships. A live run's turns and tokens need a real model; this records the fixed part (the
// skill and both agent prompts, about 4 characters a token) and checks the stated estimate (2-3 turns, 20-40k tokens a round) still leaves
// the reviewers most of it for reading code. Recorded figures go to the test log.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tokens = (f) => Math.ceil(fs.readFileSync(path.join(REPO, f), "utf8").length / 4);

test("plan-review: fixed prompt cost is a small part of the 20-40k round estimate, and the skill states it", () => {
  const skill = tokens("skills/plan/plan-review/SKILL.md");
  const agents = tokens("agents/plan-reviewer-tech.md") + tokens("agents/plan-reviewer-product.md");
  // a round: the skill once, each agent prompt once, the plan text twice (at most 6 KB, ~1.5k tokens each), the tool answer (~1.3k)
  const fixed = skill + agents + 2 * 1536 + 1300;
  console.log(`plan-cost-measure: skill ${skill} tokens, agents ${agents}, fixed per round ${fixed} (estimate 20-40k; 2-3 turns: spawn, record, reply)`);
  assert.ok(fixed < 10_000, `fixed part ${fixed} leaves under half of the 20k low estimate for reading code`);
  assert.match(fs.readFileSync(path.join(REPO, "skills/plan/plan-review/SKILL.md"), "utf8"), /about 2-3 turns and 20-40k tokens/);
});
