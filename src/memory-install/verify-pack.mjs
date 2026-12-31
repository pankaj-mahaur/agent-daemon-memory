// The verification pack's six skills as a host without a plugin skills folder gets them
// (verification plan D12/D17): copied whole (SKILL.md and references/*.md) into the host's
// own skills folder by setup, with the marker and per-folder sha codex-skills.mjs keeps
// for every folder it writes. Pure here: the source tree is read, the files are returned.
//
// Source: <package>/verify-pack/<skill>/ in the npm dist (scripts/build-memory-package.mjs
// copies it), or <repo>/skills/verify/<skill>/ in a clone. The skills name the engine as
// the plugin's server/verify.mjs; on this route the engine is the launcher's `verify`
// verb, so every such path is rewritten (and a leftover one is an error, caught at once
// by the tests, not by a user's session).

import fs from "node:fs";
import path from "node:path";
import { PRODUCT } from "../product.mjs";
import { codexSkillName } from "./command-skills.mjs";

/** The one model-invocable pack skill (the router). The five technique skills are `disable-model-invocation: true` and `user-invocable: false`, and are read through it (plan v16.2). */
export const ROUTER = "verify-change";

/** The pack's skill folders, the router first. Pinned equal to scripts/build-host-packages.mjs's list by test. */
export const VERIFY_PACK_SKILLS = Object.freeze(["verify-change", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"]);

const hasPack = (dir) => VERIFY_PACK_SKILLS.every((s) => fs.existsSync(path.join(dir, s, "SKILL.md")));

/** Where the pack's source folders are for this package, or null (none: no pack skills are installed). */
export function packSource(packageRoot) {
  return [path.join(packageRoot, "verify-pack"), path.join(packageRoot, "skills", "verify")].find(hasPack) ?? null;
}

/** The engine's program on this route, as a skill's text names it. */
const program = (launcher) => `node "${String(launcher).replace(/\\/g, "/")}" verify`;

/** A pack text with the plugin's engine path replaced by the launcher's verb. */
export function forLauncher(text, launcher) {
  const p = program(launcher);
  return text
    .replace(/\(`<plugin>\/server\/verify\.mjs` in the Claude Code plugin, [^)]*`dist\/bin\/verify\.mjs` in the installed npm package\)/g, () => `(here: \`${p}\`)`)
    .replace(/^If that path starts with a `\$`, [^\n]*\n\n/gm, "")
    .replace(/node "(?:\$\{CLAUDE_PLUGIN_ROOT\}|<plugin>)\/server\/verify\.mjs"/g, () => p)
    .replace(/node <engine>\/verify\.mjs/g, () => p)
    .replace(/`verify\.mjs (?=\w)/g, () => `\`${p} `);
}

const yaml = (v) => JSON.stringify(v);

/** The first sentence of a SKILL.md's description (a JSON-quoted YAML scalar), or null. */
function shortDescription(skillMd) {
  const m = /^description:\s*(.+)$/m.exec(skillMd);
  if (!m) return null;
  let d = m[1].trim();
  try {
    d = JSON.parse(d);
  } catch {
    d = d.replace(/^["']|["']$/g, "");
  }
  return String(d).split(". ")[0].replace(/\.$/, "") + ".";
}

/**
 * One pack skill's files for the host's skills folder → [{ path (relative to the folder), text }].
 * SKILL.md and references/*.md from the source, the engine path rewritten, and
 * agents/openai.yaml: only the router (verify-change) is picked by the model on its own; the
 * technique skills are explicit-only, reached through the router, as are the typed commands.
 */
export function renderPackSkill(skill, { src, launcher, host = "codex" }) {
  if (!VERIFY_PACK_SKILLS.includes(skill)) throw new Error(`unknown pack skill: ${skill}`);
  if (!src || !launcher) throw new Error("a pack skill needs its source folder and the launcher's path");
  const dir = path.join(src, skill);
  const typed = ["run", "report", "plan", "trust"].map((c) => `$${codexSkillName(`verify-${c}`)}`).join(", ");
  const note = [`> On this host the verification engine is \`${program(launcher)}\`: wherever this skill names \`verify.mjs\`, run that. The typed commands are ${typed}.`, ""].join("\n");
  const skillMd = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8");
  // A path with no rewrite is an error (the tests catch a new skill's text at once), not a skill that tells the model to run a file that isn't there.
  const rewrite = (name, text) => {
    const out = forLauncher(text, launcher);
    const left = /(?:\$\{CLAUDE_PLUGIN_ROOT\}|<plugin>)[^\s`"']*|\bverify\.mjs\b/.exec(out);
    if (left) throw new Error(`${skill}/${name}: the engine path "${left[0]}" has no rewrite for ${host}`);
    return out;
  };
  const rendered = rewrite("SKILL.md", skillMd);
  // The note goes right after the frontmatter.
  const end = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(rendered);
  const withNote = end ? `${rendered.slice(0, end[0].length)}\n${note}${rendered.slice(end[0].length)}` : `${note}\n${rendered}`;
  const files = [{ path: "SKILL.md", text: withNote }];
  const refs = path.join(dir, "references");
  let names = [];
  try {
    names = fs.readdirSync(refs, { withFileTypes: true }).filter((e) => e.isFile() && /^[\w.-]+\.md$/.test(e.name)).map((e) => e.name).sort();
  } catch {
    // a skill without references
  }
  for (const n of names) files.push({ path: `references/${n}`, text: rewrite(`references/${n}`, fs.readFileSync(path.join(refs, n), "utf8")) });
  files.push({
    path: "agents/openai.yaml",
    text: ["interface:", `  display_name: ${yaml(`${PRODUCT.displayName}: ${skill}`)}`, `  short_description: ${yaml(shortDescription(skillMd) ?? `${PRODUCT.displayName}'s ${skill} skill.`)}`, "policy:", `  allow_implicit_invocation: ${skill === ROUTER}`, ""].join("\n"),
  });
  return files;
}
