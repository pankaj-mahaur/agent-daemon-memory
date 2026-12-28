// The map's two hooks into wrap-up (plugin-packs-2 plan 3.2, 4.3), registered as one `augment` row for doc-new and doc-update in
// src/packs/map/index.mjs. They only act on a proposal whose target is the map doc, docs/architecture.md; every other doc is untouched.
//
//   resolveCheck(ctx, r)   at submit, after the doc kinds resolved the target: lint what the doc would become. An unresolved anchor, a size
//                          over the cap, a bad marker, a new claim line with no anchor: the proposal is refused, with the reason (the model
//                          is told; nothing is stored). Synchronous (wrap-up does not await it).
//   afterApply(ctx, r)     after wrap-up applied it: rebuild the index, so the drift check compares with the version just written.
//
// Neither changes the proposal or the write.

import path from "node:path";
import { readExact } from "../../wrapup/util.mjs";
import { applyEdits } from "../../wrapup/diff.mjs";
import { MAP_DOC, parseMap } from "./sections.mjs";
import { lintMap, refusalReason } from "./lint.mjs";
import { trackedFiles } from "./tree.mjs";
import { readMapDoc } from "./doc.mjs";

export const isMapTarget = (target) => String(target ?? "").replace(/\\/g, "/").toLowerCase() === MAP_DOC;

const refuse = (why) => ({ ok: false, why });

export function resolveCheck(ctx, r) {
  const p = r?.p ?? ctx?.p;
  if (!p || !isMapTarget(p.target)) return undefined;
  let base = null;
  let text;
  if (p.kind === "doc-update") {
    const cur = readExact(path.join(ctx.cwd, MAP_DOC));
    if (typeof cur.text !== "string") return refuse("map lint: docs/architecture.md can't be read as text");
    base = cur.text;
    const applied = applyEdits(base, { edits: p.edits, append: p.append });
    if (!applied.ok) return refuse(`map lint: ${applied.why}`);
    text = applied.text;
  } else if (p.kind === "doc-new") {
    text = p.body;
    // A map made from the root ARCHITECTURE.md (`packs map adopt`): its lines are the project's own words, not new claims.
    const root = readMapDoc(ctx.cwd, "ARCHITECTURE.md");
    if (root.ok) base = root.text;
  } else return undefined;
  const hadMap = p.kind === "doc-update" && parseMap(base).sections.length > 0;
  const nowMap = parseMap(text).sections.length > 0;
  // A plain doc that stays plain is not a map edit. A new map doc has markers; an edit does not remove the markers of a map.
  if (!hadMap && !nowMap && p.kind === "doc-update") return undefined;
  if (hadMap && !nowMap) return refuse("map lint: this edit would remove every section marker of the project map");
  const files = trackedFiles(ctx.cwd, { remainingMs: 4000 });
  const lint = lintMap(text, { files, base });
  if (!lint.ok) return refuse(refusalReason(lint.problems));
  return undefined;
}

/** Rebuild the index from the doc as it is now → { ok, text } or null when the target is not the map. */
export async function afterApply(ctx) {
  if (!isMapTarget(ctx?.p?.target)) return null;
  const [{ adRoot }, { packProjectKey }, { rebuildIndex }] = await Promise.all([import("../../ad-root.mjs"), import("../project-key.mjs"), import("./map-index.mjs")]);
  const env = ctx.env ?? process.env;
  const project = packProjectKey(ctx.cwd, { create: true, env });
  const idx = project ? rebuildIndex({ cwd: ctx.cwd, root: adRoot({ env }), project, keepStale: true }) : { ok: false, why: "no project key" };
  return { ok: true, text: idx.ok ? "Project map index rebuilt." : `Project map index not rebuilt (${idx.why}): run \`packs map index\`.` };
}
