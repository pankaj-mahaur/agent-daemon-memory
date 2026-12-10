// The map's two hooks into wrap-up (plugin-packs-2 plan 3.2, 4.3), registered as one `augment` row for doc-new and doc-update in
// src/packs/map/index.mjs. They only act on a proposal whose target is the map doc, docs/architecture.md; every other doc is untouched.
//
//   resolveCheck(ctx, r)   at submit, after the doc kinds resolved the target: lint what the doc would become. An unresolved anchor, a size
//                          over the cap, a bad marker, a new claim line with no anchor: the proposal is refused, with the reason (the model
//                          is told; nothing is stored). Synchronous (wrap-up does not await it).
//   afterApply(ctx, r)     after the user's own review applied it: seal the version the user just applied as accepted when they can be said
//                          to have reviewed all of it (a new doc, or an edit of the version they had accepted), and rebuild the index.
//                          The review token is not handed over: apply gives a one-shot `ctx.useToken(fn)`.
//
// Neither changes the proposal or the write.

import path from "node:path";
import { createHash } from "node:crypto";
import { readExact } from "../../wrapup/util.mjs";
import { applyEdits } from "../../wrapup/diff.mjs";
import { MAP_DOC, docSha, parseMap } from "./sections.mjs";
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

const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const lf = (t) => String(t).replace(/\r\n?/g, "\n");

/**
 * Seal the version apply just wrote, when the user can be said to have reviewed all of it:
 *   - a new doc (doc-new): the applied text is the whole reviewed body;
 *   - an edit of a doc whose text before the apply was the version the user accepted: the accepted text plus the reviewed edit.
 * An edit of a doc the user never accepted is not sealed: it would launder the untouched sections (a one-line edit must not accept a
 * hostile paragraph nobody showed the user). They run `packs map accept`, which shows them the whole text.
 * The text sealed is what apply computed (its own record of the write: ops[0].after is that text's hash), never a re-read of the file.
 */
export async function afterApply(ctx, result) {
  const p = ctx?.p;
  if (!p || !isMapTarget(p.target)) return null;
  if (p.host === "map-adopt") return null; // `packs map adopt` shows the whole text and seals it itself
  const { adRoot } = await import("../../ad-root.mjs");
  const { packProjectKey } = await import("../project-key.mjs");
  const { readAccepted } = await import("./trust.mjs");
  const op = result?.ops?.[0];
  const env = ctx.env ?? process.env;
  const note = "Not sealed as accepted: run `packs map accept` in your own terminal (it shows you the whole text).";
  if (!op || typeof op.after !== "string") return { ok: true, text: note };
  const root = adRoot({ env });
  const project = packProjectKey(ctx.cwd, { create: true, env });
  if (!project) return { ok: true, text: note };
  let text = null;
  if (op.type === "create" && p.kind === "doc-new" && typeof p.body === "string" && sha256(p.body) === op.after) text = p.body;
  else if (op.type === "modify" && typeof op.before === "string") {
    const prior = readAccepted(root, project, MAP_DOC);
    if (prior.ok && prior.record.docSha === docSha(lf(op.before))) {
      const applied = applyEdits(op.before, { edits: p.edits ?? [], append: p.append ?? "" });
      if (applied.ok && sha256(applied.text) === op.after) text = applied.text;
    }
  }
  if (text === null || !parseMap(text).sections.length) return { ok: true, text: note };
  if (typeof ctx.useToken !== "function") return { ok: true, text: note };
  const { sealAccepted } = await import("./seal.mjs");
  const sealed = ctx.useToken((token) => sealAccepted({ root, project, rel: MAP_DOC, text, token }));
  const { rebuildIndex } = await import("./map-index.mjs");
  const idx = rebuildIndex({ cwd: ctx.cwd, root, project, text: lf(text) });
  const here = readMapDoc(ctx.cwd);
  const moved = !here.ok || here.sha !== sealed.sha ? " The file differs from what was applied (it changed since): it is not accepted, run `packs map accept`." : "";
  return { ok: true, text: `Project map accepted by you (${sealed.sha.slice(0, 8)}); ${idx.ok ? "index rebuilt." : `index not rebuilt (${idx.why}): run \`packs map index\`.`}${moved}` };
}
