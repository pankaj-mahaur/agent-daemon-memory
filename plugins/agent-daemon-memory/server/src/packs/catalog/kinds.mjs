// The catalog pack's wrap-up rows: the one kind that adopts a reviewed item, and what runs after a skill edit on an
// installed copy. Small on purpose: the registry is read by the prompt hook and the MCP tool list, so whatever reads
// catalog data is loaded only when a proposal needs it (require of an ES module; the `new URL` shape is how the package
// build finds a file that is not imported, and ships it).
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { command } from "../../product.mjs";

const load = (url) => createRequire(import.meta.url)(fileURLToPath(url));
const adopt = () => load(new URL("./adopt.mjs", import.meta.url));

/** Wrap-up's two questions for the catalog, asked through the registry so that it names no catalog code. */
export const draftOverlap = (draft, ctx) => load(new URL("./overlap.mjs", import.meta.url)).draftOverlap(draft, ctx);
export const templateOf = (id, ctx) => load(new URL("./template.mjs", import.meta.url)).templateOf(id, ctx);

const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const WHY_MAX = 240;

/** The only agent-written text that is kept is `why`: the installed bytes come from the shipped item. */
function validate(raw, p, h) {
  const no = (why) => ({ ok: false, why: `catalog-adopt: ${why}` });
  // Stored as `item`: a record's own `id` is the proposal's, and apply validates the stored record again.
  const item = raw.item ?? raw.id;
  if (!h.isStr(item) || !NAME.test(item)) return no("id is a catalog item's id");
  if (!Number.isInteger(raw.version) || raw.version < 1) return no("version is the item's version, a whole number");
  const scope = raw.scope ?? "project";
  if (scope !== "project" && scope !== "user") return no('scope is "project" or "user"');
  const as = raw.as ?? "";
  if (as !== "" && (!h.isStr(as) || !NAME.test(as))) return no("as is a skill name (lower-case letters, digits, hyphens)");
  if (h.isStr(raw.why) && raw.why.trim().length > WHY_MAX) return no(`why is at most ${WHY_MAX} characters`);
  Object.assign(p, { item, version: raw.version, scope, target: item }, as && as !== item ? { as } : {});
  return { ok: true, p };
}

/** The review shows the item's own words, the plan and what would be written: all of it stored at submit. */
const render = {
  detail: (p, h) => `adopt ${h.clean(p.item, 64)} v${p.version} as ${h.clean(p.as ?? p.item, 64)} (${h.clean(p.scope, 10)})`,
  view: (p, h) => [
    `reviewed item: ${h.clean(p.item, 64)} v${p.version} (${h.clean(p.item_tier ?? "", 20)}, ${h.clean(p.licence ?? "", 60)}). Reviewed reference text; it grants no permission.`,
    ...(p.about ? [`what it is for: ${h.clean(p.about, 400)}`] : []),
    ...(p.stops ? [`where it stops: ${h.clean(p.stops, 800)}`] : []),
    ...String(p.plan ?? "").split("\n").map((l) => h.clean(l, 200)),
    ...(p.writes ?? []).map((w) => `  sha ${h.clean(w, 200)}`),
    ...(p.hint ? [h.clean(p.hint, 200)] : []),
  ],
};

/** One command per scope for the adoptions the per-session limit left out. */
function overflowHint(dropped) {
  const runs = ["project", "user"].flatMap((scope) => {
    const ids = [...new Set(dropped.filter((p) => p.scope === scope).map((p) => p.item))];
    return ids.length ? [`run \`${command(`catalog install ${ids.join(" ")}${scope === "user" ? " --scope user" : ""}`)}\``] : [];
  });
  return `${dropped.length} more: ${runs.join(" and ")} in your terminal`;
}

const adoptRow = {
  name: "catalog-adopt",
  tier: "C",
  family: "catalog",
  label: "adopt a catalog item",
  counts: "other",
  // It adopts a reviewed, versioned item and claims nothing about the session, so no quotes are asked for.
  evidence: false,
  keyBy: "target",
  schemaText: ` catalog-adopt: "id": "<catalog item id>", "version": <its number>, "scope": "project"|"user", "as": "<name>" (optional), "why" 240 at most`,
  validate,
  resolve: (ctx) => adopt().resolveAdopt(ctx),
  apply: (ctx) => adopt().applyAdopt(ctx),
  render,
  // Undo is the generic replay of the recorded create ops; a skill folder of another host or project root is added.
  undo: { strictSig: true, extraRoot: (cwd, real, env) => adopt().extraRoot(cwd, real, env) },
  overflowHint,
};

export const kinds = [
  adoptRow,
  { augment: ["catalog-adopt", "skill-update", "skill-lesson"], afterApply: (ctx) => adopt().afterApply(ctx) },
];
