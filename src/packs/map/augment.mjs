// The map's two hooks into wrap-up (plugin-packs-2 plan 3.2, 4.3), registered as one `augment` row for doc-new and doc-update in
// src/packs/map/index.mjs. They only act on a proposal whose target is the map doc, docs/architecture.md; every other doc is untouched.
//
//   resolveCheck(ctx, r)   at submit, after the doc kinds resolved the target: lint what the doc would become. An unresolved anchor, a size
//                          over the cap, a bad marker, a new claim line with no anchor: the proposal is refused, with the reason (the model
//                          is told; nothing is stored). Synchronous (wrap-up does not await it).
//   afterApply(ctx, r)     after the user's own review applied it: seal the version the user just applied as accepted, and rebuild the index.
//                          It needs the review token apply passes in `ctx.token`; without one nothing is sealed.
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
    // A map made from the root ARCHITECTURE.md (`packs map adopt`): its lines are the user's own words, not new claims.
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

export async function afterApply(ctx) {
  const p = ctx?.p;
  if (!p || !isMapTarget(p.target)) return null;
  const [{ packProjectKey }, { adRoot }] = await Promise.all([import("../project-key.mjs"), import("../../ad-root.mjs")]);
  const doc = readMapDoc(ctx.cwd);
  if (!doc.ok) return null;
  const parsed = parseMap(doc.text);
  if (!parsed.sections.length) return null; // a plain doc: there is no map to accept
  if (!ctx.token) return { ok: true, text: "Not sealed as accepted: apply gave no review token. Run `packs map accept` in your own terminal." };
  const env = ctx.env ?? process.env;
  const root = adRoot({ env });
  const project = packProjectKey(ctx.cwd, { create: true, env });
  if (!project) return { ok: true, text: "Not sealed: no project key. Run `packs map accept` in your own terminal." };
  const { sealAccepted } = await import("./seal.mjs");
  const sealed = sealAccepted({ root, project, rel: doc.rel, text: doc.text, token: ctx.token });
  const { rebuildIndex } = await import("./map-index.mjs");
  const idx = rebuildIndex({ cwd: ctx.cwd, root, project, text: doc.text });
  return { ok: true, text: `Project map accepted by you (${sealed.sha.slice(0, 8)}); ${idx.ok ? "index rebuilt." : `index not rebuilt (${idx.why}): run \`packs map index\`.`}` };
}
