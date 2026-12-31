// The paths a shipped skill or agent names are there in the built plugin, and a command works however the skill was opened. Claude Code fills
// ${CLAUDE_PLUGIN_ROOT} in only when it loads a skill itself; a skill that another one opens by path is read as it is, and in the shell the
// variable is empty. So a step skill names the folder in words, and a skill the model or the user starts says what to do when it was not filled in.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NAME, build } from "../scripts/build-host-packages.mjs";
import { VERIFY_PACK_SKILLS, renderPackSkill } from "../src/memory-install/verify-pack.mjs";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-plugin-paths-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const { built } = build({ out: path.join(TMP, "out"), targets: ["claude-code"] });
const ROOT = path.join(built["claude-code"], "plugins", NAME);
const SKILLS = fs.readdirSync(path.join(ROOT, "skills")).map((dir) => ({ dir, text: fs.readFileSync(path.join(ROOT, "skills", dir, "SKILL.md"), "utf8") }));
const step = (s) => /^user-invocable: false$/m.test(s.text);
const typed = (s) => /^disable-model-invocation: true$/m.test(s.text);

test("a skill that is opened by path holds no variable, and says where its program is", () => {
  const steps = SKILLS.filter(step);
  assert.equal(steps.length, 9);
  for (const s of steps) assert.doesNotMatch(s.text, /\$\{CLAUDE_/, s.dir);
  const named = SKILLS.filter((s) => s.text.includes("<plugin>"));
  assert.ok(named.length >= 5, named.map((s) => s.dir).join(" "));
  for (const s of named) {
    assert.ok(s.text.includes(`<plugin>/skills/${s.dir}/SKILL.md`), `${s.dir}: its own path shows what <plugin> is`);
    for (const [, rel] of s.text.matchAll(/<plugin>\/([\w./-]*\w)/g)) assert.ok(fs.existsSync(path.join(ROOT, rel)), `${s.dir}: ${rel}`);
  }
});

test("a skill the model picks, with the variable in a command, says what to do when it was not filled in", () => {
  const picked = SKILLS.filter((s) => !typed(s) && /\$\{CLAUDE_PLUGIN_ROOT\}/.test(s.text));
  assert.deepEqual(picked.map((s) => s.dir).sort(), [NAME, "verify-change"].sort());
  for (const s of picked) assert.match(s.text, /If that path starts with a `\$`, you opened this file by its path/, s.dir);
});

test("every skills folder an agent or a skill sends the reader to is there", () => {
  const agents = fs.readdirSync(path.join(ROOT, "agents")).map((f) => ({ from: `agents/${f}`, text: fs.readFileSync(path.join(ROOT, "agents", f), "utf8") }));
  let seen = 0;
  for (const { from, text } of agents) for (const [, p] of text.matchAll(/`(skills\/[\w*./-]+)`/g)) {
    seen++;
    const [, folder, rest] = p.split("/");
    const re = new RegExp(`^${folder.replace(/\*/g, "[\\w-]*")}$`);
    assert.ok(SKILLS.some((s) => re.test(s.dir) && fs.existsSync(path.join(ROOT, "skills", s.dir, p.split("/").slice(2).join("/") || "."))), `${from}: ${p} (${rest})`);
  }
  assert.ok(seen >= 2, "the verifier names the guides' folder");
  for (const s of SKILLS) for (const [, p] of s.text.matchAll(/`\.\.\/([\w-]+\/SKILL\.md)`/g)) assert.ok(fs.existsSync(path.join(ROOT, "skills", p)), `${s.dir}: ../${p}`);
});

test("the setup route has the installed command in place of the plugin's folder", () => {
  const src = path.join(ROOT, "skills");
  for (const s of VERIFY_PACK_SKILLS) {
    const text = renderPackSkill(s, { src, launcher: "/l/run.mjs" }).map((f) => f.text).join("\n");
    assert.doesNotMatch(text, /<plugin>|CLAUDE_PLUGIN_ROOT|If that path starts with/, s);
  }
});
