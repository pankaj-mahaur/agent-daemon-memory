// Uninstall removes only unchanged skill folders ad published (memory-install/published-skills.mjs).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { removePublishedSkills, MARKER } from "../src/memory-install/published-skills.mjs";
import { skillSha } from "../src/digest/skill-lesson.mjs";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-pub-skills-"));
after(() => fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const skill = (name, d) => `---\nname: ${name}\ndescription: Use when testing (${d}).\n---\n\n# ${name}\n`;
function published(root, name) {
  const dir = path.join(HOME, root, "skills", name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), skill(name, "A"));
  fs.writeFileSync(path.join(dir, MARKER), JSON.stringify({ name, version: 1, sha256: skillSha(skill(name, "A")) }));
  return dir;
}

test("uninstall removes only unchanged skill folders of ours", () => {
  const first = published("host-a", "pub-a");
  const second = published("host-b", "pub-a");
  fs.writeFileSync(path.join(second, "SKILL.md"), skill("pub-a", "edited"));
  const rec = (dir) => ({ skills: { "pub-a": { version: 1, sha256: "x", path: dir } } });
  assert.deepEqual(removePublishedSkills(rec(first)).map((r) => r.line), [`removed the skill pub-a (${first})`]);
  assert.ok(!fs.existsSync(first));
  const kept = removePublishedSkills(rec(second))[0];
  assert.equal(kept.action, "kept");
  assert.match(kept.line, /kept the skill .*: it was changed outside ad/);
  assert.ok(fs.existsSync(path.join(second, "SKILL.md")));
  // Already gone: said so, not counted as removed.
  assert.deepEqual(removePublishedSkills(rec(first)).map((r) => r.action), ["gone"]);
  // No marker: not ours.
  const bare = path.join(HOME, "bare", "skills", "pub-b");
  fs.mkdirSync(bare, { recursive: true });
  fs.writeFileSync(path.join(bare, "SKILL.md"), skill("pub-b", "A"));
  assert.equal(removePublishedSkills({ skills: { "pub-b": { path: bare } } })[0].action, "kept");
  // A forged ledger path outside a skill folder of that name is ignored.
  assert.deepEqual(removePublishedSkills({ skills: { "pub-a": { path: HOME } } }), []);
  assert.ok(fs.existsSync(HOME));
  assert.deepEqual(removePublishedSkills(null), []);
});
