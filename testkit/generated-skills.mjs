// Fixtures for the generated-skill budget and cap tests (packs-2 E3): a skill the wrap-up created is an APPLIED `skill-new` proposal whose skill
// is still on disk. This writes both, the way an apply leaves them, without the review token.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { addProposal, updateProposal } from "../src/wrapup/store.mjs";

export const DAY = 86_400_000;

/** A short description made of words no other name's description shares (so the dedupe check never takes two of them for one skill). */
export const uniqueDescription = (name) => `Use when ${[1, 2, 3, 4, 5].map((i) => `q${createHash("sha256").update(`${name}${i}`).digest("hex").slice(0, 7)}`).join(" ")} come up in this project`;

/** A skill folder in the user's skills (the world's HOME). → the file. */
export function writeUserSkill(world, name, description, body = "1. one\n2. two\n") {
  const file = path.join(world.claudeDir, "skills", name, "SKILL.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
  return file;
}

/**
 * A proposal in the store at a status. `status: "applied"` with `daysAgo` makes it an applied one `daysAgo` days old; `skill: false`
 * leaves the skill folder out (a retired or deleted one).
 */
export function storedNewSkill(world, name, { description = uniqueDescription(name), status = "applied", daysAgo = 1, kind = "skill-new", skill = true, now = Date.now(), appliedScope = undefined } = {}) {
  const body = `---\nname: ${name}\ndescription: ${description}\n---\nSteps for ${name}.\n`;
  if (skill) writeUserSkill(world, name, description, `Steps for ${name}.\n`);
  const rec = addProposal(world.project, { kind, title: `new skill ${name}`, why: "", confidence: 0.6, evidence: [], target: name, scope: "user", body: kind === "skill-new" ? body : undefined, edits: kind === "skill-new" ? undefined : [], append: kind === "skill-new" ? undefined : "x" }, { now: now - daysAgo * DAY });
  return updateProposal(world.project, rec.id, status === "pending" ? {} : { status, applied_at: now - daysAgo * DAY, updated_at: now - daysAgo * DAY, ...(appliedScope ? { applied_scope: appliedScope } : {}) });
}
