// The skills the packs ship (plugin-packs-2 plan, 3.6), driven by the registry: packs/<pack>/index.mjs `skills` is
// [{ name, dir, router }] — `dir` is the skill's source folder in the repo (skills/<pack>/<name>), `router` is true for the one
// model-invocable entry of a pack (the others are `disable-model-invocation: true`; one that is only a step of another skill is `user-invocable: false` as well). Each skill is SKILL.md plus
// references/*.md, nothing else.
//
// Three consumers, none of which names a pack:
//   scripts/build-host-packages.mjs  the Claude Code plugin's skills/<name>/
//   scripts/build-memory-package.mjs the npm package's pack-skills/<name>/ (the data the installer copies)
//   memory-install/codex-skills.mjs  the host's own skills folder, with its policy file (implicit use only for the router)
// A pack skill names tools by their bare names and holds no engine path, so the other host's copy is the same text.

import fs from "node:fs";
import path from "node:path";
import { fromPacks } from "./registry.mjs";

const NAME = /^[a-z][a-z0-9-]{1,40}$/;

const HOSTS = Object.freeze(["claude", "codex"]);

/** Every pack skill: [{ pack, name, dir, router, hosts }]. `hosts` (default both): a Claude-only skill (plan-review, which runs subagents) is not installed on Codex. */
export const packSkills = () =>
  fromPacks("skills").map(({ pack, item }) => {
    if (!NAME.test(item.name) || !/^skills\/[a-z0-9-]+\/[a-z0-9-]+$/.test(item.dir)) throw new Error(`pack skill ${JSON.stringify(String(item.name)).slice(0, 40)}: bad name or folder`);
    const hosts = item.hosts === undefined ? HOSTS : item.hosts;
    if (!Array.isArray(hosts) || !hosts.length || hosts.some((h) => !HOSTS.includes(h))) throw new Error(`pack skill ${item.name}: hosts is a list of ${HOSTS.join(", ")}`);
    return { pack, name: item.name, dir: item.dir, router: item.router === true, hosts: [...hosts] };
  });

/** The pack skills one host gets. */
export const packSkillsFor = (host) => packSkills().filter((s) => s.hosts.includes(host));

/** The names of the model-invocable pack skills (the routers). */
export const packRouters = () => packSkills().filter((s) => s.router).map((s) => s.name);

/** Where a skill's files are under a package or clone folder: the package's own `pack-skills/<name>` (the npm dist), else the repo's folder. → the folder, or null. */
export function packSkillSource(pkg, skill) {
  return [path.join(pkg, "pack-skills", skill.name), path.join(pkg, skill.dir)].find((d) => fs.existsSync(path.join(d, "SKILL.md"))) ?? null;
}

/**
 * A pack skill that has the user type a command names the exact release: the source keeps a placeholder, and whatever
 * copies the skill to where it is read puts the version in. → the text.
 */
export const VERSION_STAMP = "__RELEASE_VERSION__";
export const stampVersion = (text, version) => (version ? text.replaceAll(VERSION_STAMP, version) : text);

/** SKILL.md, then references/*.md → [{ path (relative), text }]. */
export function readPackSkill(dir) {
  const files = [{ path: "SKILL.md", text: fs.readFileSync(path.join(dir, "SKILL.md"), "utf8") }];
  let refs = [];
  try {
    refs = fs.readdirSync(path.join(dir, "references"), { withFileTypes: true }).filter((e) => e.isFile() && /^[\w.-]+\.md$/.test(e.name)).map((e) => e.name).sort();
  } catch {
    // a skill without references
  }
  for (const n of refs) files.push({ path: `references/${n}`, text: fs.readFileSync(path.join(dir, "references", n), "utf8") });
  return files;
}
