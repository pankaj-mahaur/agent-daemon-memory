// A wrap-up world with invented catalog data of the running version, found the way a host names a plugin folder.
// Everything is in temp folders.
import { after } from "node:test";
import path from "node:path";
import { ownVersion } from "../src/memory/own-version.mjs";
import { dataFor, skillItem } from "./catalog-install.mjs";
import { pluginRoot } from "./catalog-serve.mjs";
import { makeItem } from "./catalog-tree.mjs";
import { makeWorld } from "./wrapup-fixtures.mjs";

export const ABOUT = "counting wet crates in the orchard store";
export const STEPS = "Weigh the wet crate, label the crate, stack the orchard pallet, record the tally.";

const of = (kind, id, over, body) => ({ ...makeItem(id, { kind, title: id.replace(/-/g, " "), ...over }, { body }), refs: {} });
const skill = (id, over = {}) => skillItem(id, { about: ABOUT, text: `${STEPS}\n\n## Stops\n\nStop when the scale is broken.`, ...over });

export function items() {
  return [
    skill("crate-count"),
    skillItem("pallet-wrap", { about: "wrapping a finished pallet for the lorry", links: { requires: ["crate-count"] } }),
    skillItem("unread-item", { about: "sorting bruised pears", status: "proposed" }),
    skillItem("lab-item", { about: "grafting young plum trees", tier: "experimental" }),
    skillItem("gated-item", { about: "spraying the far field", gate: ["authorised-use"] }),
    of("rule", "wet-rule", {}, "# Wet rule\n\n## Rule\n\nNever stack wet crates."),
    of("template", "harvest-note", {}, "# Harvest note\n\n## Context\n\nWhat was picked.\n\n## Decision\n\nWhat changes.\n\n## Follow up {date}\n\nWho checks."),
  ];
}

/** `{ world, project, env, proposal(over), draft(name, over) }`; process.env points at the built data. */
export function catalogWorld(prefix, extra = []) {
  const t = { after: (fn) => after(fn) };
  const plugin = pluginRoot(t);
  dataFor(t, [...items(), ...extra], { bundles: [], version: ownVersion(), out: path.join(plugin, "catalog") });
  const world = makeWorld({ prefix });
  after(() => world.cleanup());
  process.env.CLAUDE_PLUGIN_ROOT = plugin;
  return { world, project: world.project, plugin };
}

export const EVIDENCE = ["rename parse to parseText in src/parser.js and update the docs"];

export const adopt = (over = {}) => ({ kind: "catalog-adopt", title: "Adopt the crate count", why: "the same count was done by hand again", id: "crate-count", version: 1, scope: "project", ...over });

/** A drafted skill; by default it says what the catalog item crate-count says. */
export const draft = (name, { about = ABOUT, steps = STEPS, ...over } = {}) => ({
  kind: "skill-new",
  title: `A skill for ${name}`,
  why: "the same count was done by hand again",
  target: name,
  body: `---\nname: ${name}\ndescription: Use when ${about}.\n---\n# ${name}\n\n## Steps\n\n${steps}\n`,
  evidence: EVIDENCE,
  ...over,
});
