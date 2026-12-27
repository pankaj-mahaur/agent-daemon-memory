// A home, a project and built data with one invented item of every kind, for the install tests.
// Everything is in temp folders.
import fs from "node:fs";
import path from "node:path";
import { shippedNames } from "../src/catalog/build/reserved.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { installContext } from "../src/catalog/runtime/installed.mjs";
import { builtData, fillers, wordItem } from "./catalog-serve.mjs";
import { makeBundle, makeItem, tempDir, writeFiles } from "./catalog-tree.mjs";

export const VERSION = "9.9.9";

const of = (kind, id, over = {}, md = {}) => ({ ...makeItem(id, { kind, title: id.replace(/-/g, " "), ...over }, md), refs: md.refs ?? {} });

/** A skill; `v` above 1 is a later catalog version of the same id. */
export function skillItem(id, { v = 1, text = "Count the crates.", refs = {}, ...over } = {}) {
  const body = `# ${id}\n\n## Steps\n\n${text}\n\n## Done means\n\nThe count matches.`;
  return wordItem(id, { body, refs, version: v, ...over });
}

/** One of each kind. `changed` replaces items by id (a later catalog). */
export function everyKind(changed = {}) {
  const items = [
    skillItem("orchard-check", { refs: { "scale-notes": "# Scale notes\n\nRead when: the scale is odd." }, links: { requires: ["crate-rule"], pairs_with: ["orchard-walk"] } }),
    of("workflow", "orchard-walk", {}, { body: "# Walk\n\nThen use <<item:orchard-check>>." }),
    of("workflow", "far-walk", {}, { body: "# Far\n\nPlain." }),
    of("preset", "orchard-preset", {}, { body: "# Preset\n\nPlain." }),
    of("agent", "crate-refuter", { needs: ["subagents"] }, { body: "# Refuter\n\n## Role\n\nTries one claim.\n\n## Rules\n\n- Read only.", front: { tools: "Read, Grep", model: "inherit" } }),
    of("agent", "crate-cards", {}, { body: "# Cards\n\n## Role\n\nTwo cards.\n\n## Card counter\n\nCounts." }),
    of("template", "basket-note", {}, { body: "# Note {basket}\n\n## Fill in\n\nThe count." }),
    of("learning", "crate-lessons", { parent: "orchard-check" }, { body: "# Lessons\n\n## Lessons\n\n- Weigh the empty crate first.\n- Label before stacking." }),
    of("learning", "stray-lessons", { parent: "far-walk" }, { body: "# Stray\n\n## Lessons\n\n- Count twice." }),
    of("reference", "label-sheet", { parent: "orchard-check" }, { body: "# Label sheet\n\nRead when: labels differ." }),
    of("reference", "loose-sheet", {}, { body: "# Loose sheet\n\nRead when: nothing else fits." }),
    of("rule", "crate-rule", {}, { body: "# Crate rule\n\n## Rule\n\nNever stack wet crates." }),
  ];
  return items.map((i) => changed[i.meta.id] ?? i);
}

export const orchardBundle = makeBundle("orchard-set", ["orchard-check", "orchard-walk", "basket-note"]);

export function dataFor(t, items = everyKind(), { bundles = [orchardBundle], version = VERSION, out } = {}) {
  // The names the shipped data holds as taken: the host's and the memory plugin's own.
  return builtData(t, [...items, ...fillers()], { version, bundles, out, files: { "shipped-names.json": shippedNames() } });
}

/** A home with no state and a git project in it. `ctx(data)` is what a verb gets. */
export function world(t) {
  const home = fs.realpathSync.native(tempDir(t));
  const project = path.join(home, "work", "orchard");
  writeFiles(project, { "README.md": "orchard\n", ".git/HEAD": "ref: refs/heads/main\n" });
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  const root = path.join(home, ".agent-daemon");
  const env = { HOME: home, USERPROFILE: home, AD_ROOT: root };
  const ctx = (data, { cwd = project, version = VERSION } = {}) => installContext({ index: openCatalog({ env, dirs: [data], version }), cwd, env });
  return { home, project, root, env, ctx };
}

/** Every file and folder under `dir` with its text, ad's own folder left out. */
export function snapshot(dir) {
  const out = {};
  const walk = (at, rel) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const name = `${rel}${e.name}`;
      if (name === ".agent-daemon" || e.name === ".git") continue;
      const full = path.join(at, e.name);
      if (e.isDirectory()) {
        out[`${name}/`] = "";
        walk(full, `${name}/`);
      } else out[name] = e.isSymbolicLink() ? `-> ${fs.readlinkSync(full)}` : fs.readFileSync(full, "utf8");
    }
  };
  walk(dir, "");
  return out;
}

export const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
export const exists = (...p) => fs.existsSync(path.join(...p));
