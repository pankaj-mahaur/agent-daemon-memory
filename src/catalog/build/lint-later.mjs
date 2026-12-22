// The rules completed later (CK-90 to CK-93, CK-95 to CK-97, CK-99): each runs its plainest
// case now, so it is wired and seen to fail.
import { HOSTS, NEEDS } from "../runtime/hosts.mjs";
import { overlapCoefficient, tokens } from "../../packs/trigger-score.mjs";
import { renderSkillMd } from "./render.mjs";
import { SKILL_LIKE } from "./schema.mjs";
import { arr, obj, perItem, str, textsOf } from "./lint-common.mjs";

/** Gates of the retrieval bench: thresholds.json may raise them, never lower them. */
const FLOORS = { hit_at_1: [0.7, "min"], recall_at_5: [0.9, "min"], harmful_sibling_rate: [0.15, "max"], no_answer_precision: [0.85, "min"] };

/** Cases a trigger set holds by class: [fewest, most, find, not, near-miss]. */
const classOf = (m, typed) => {
  if (m.tier === "core" || (m.tier === "curated" && typed)) return [20, 20, 10, 10, 8];
  return m.tier === "experimental" ? [4, 30, 2, 2, 1] : [6, 30, 4, 2, 1];
};

export const LATER_RULES = {
  // The description overlap only; the body score and the near-duplicate shingles come later.
  "CK-90": (ctx) => {
    const words = ctx.items.filter((i) => str(i.meta.description)).map((i) => ({ i, set: new Set(tokens(i.meta.description)) }));
    const hits = [];
    for (let a = 0; a < words.length; a++) {
      for (let b = a + 1; b < words.length; b++) {
        const [x, y] = [words[a], words[b]];
        let shared = 0;
        for (const w of x.set) if (y.set.has(w)) shared++;
        // By its definition, d is only counted when at least 5 words are shared.
        if (shared < 5) continue;
        const d = overlapCoefficient(x.set, y.set);
        if (d < 0.45) continue;
        const same = x.i.meta.category === y.i.meta.category;
        const declared = arr(x.i.meta.siblings).some((s) => obj(s).id === y.i.id);
        const say = `description overlap ${d.toFixed(2)} with ${y.i.id}`;
        const pair = [x.i.id, y.i.id];
        if (same && d >= 0.7) hits.push([x.i.id, `${say}: rewrite one or merge`, "fail", pair]);
        else if (same && !declared) hits.push([x.i.id, `${say}: declare them siblings`, "fail", pair]);
        else if (d >= 0.7) hits.push([x.i.id, `${say}, across categories`, "warn", pair]);
      }
    }
    return hits;
  },
  // Case counts only; the sibling-steal run over search() comes later.
  "CK-91": (ctx) => {
    const typed = new Set(ctx.bundles.flatMap((b) => arr(b.bundle.members).filter((m) => !m?.on_demand).map((m) => m?.id)));
    return perItem((item, add) => {
      if (!item.trigger) return;
      const cases = arr(item.trigger.cases).map(obj);
      const [fewest, most, find, not, near] = classOf(item.meta, SKILL_LIKE.includes(item.meta.kind) && typed.has(item.id));
      const count = (test) => cases.filter(test).length;
      const got = [cases.length, count((c) => c.expect === "find"), count((c) => c.expect === "not"), count((c) => c.expect === "not" && c.style === "near-miss")];
      if (got[0] < fewest || got[0] > most || got[1] < find || got[2] < not || got[3] < near) {
        add(`trigger set has ${got[0]} cases (${got[1]} find, ${got[2]} not, ${got[3]} near-miss); this item needs ${fewest} to ${most} (${find}, ${not}, ${near})`);
      }
    })(ctx);
  },
  "CK-92": (ctx) => Object.entries(FLOORS).flatMap(([name, [floor, way]]) => {
    const gate = ctx.options.thresholds?.[name]?.gate;
    const low = typeof gate === "number" && (way === "min" ? gate < floor : gate > floor);
    return low ? [["evals/catalog/thresholds.json", `${name}: gate ${gate} is looser than ${floor}`]] : [];
  }),
  // The size caps of the shipped data, from the build itself; the listing budget test comes later.
  "CK-93": (ctx) => ctx.built.findings.filter((f) => f.rule === "CK-93").map((f) => [f.id, f.message]),

  "CK-95": (ctx) => {
    if (!ctx.options.release) return [];
    const hits = ctx.items.filter((i) => i.meta.status === "proposed").map((i) => [i.id, "a proposed item does not ship"]);
    const proof = ctx.files.get("generated/attestation.json");
    let tree = null;
    try {
      tree = JSON.parse(proof.toString("utf8")).treeSha;
    } catch {}
    if (!ctx.lock || tree !== ctx.lock.tree_sha) hits.push(["generated/attestation.json", "missing, or made over another tree"]);
    return hits;
  },
  // The release scanner of the flows, handed in.
  "CK-96": (ctx) => {
    if (!ctx.options.release || !ctx.options.flowsHits) return [];
    // The source texts: in a shard the quotes are escaped and a rule would miss them.
    return ctx.items.flatMap((i) => textsOf(i).flatMap(([file, text]) => arr(ctx.options.flowsHits(`catalog/${i.id}/${file}`, text)).map((h) => [i.id, `${file}: release text rule: ${h.why}`])));
  },
  // Goldens come later: each canary is { id, host, golden }.
  "CK-97": (ctx) => arr(ctx.options.canaries).flatMap(({ id, host, golden }) => {
    const item = ctx.byId.get(id);
    let out = null;
    try {
      out = renderSkillMd(item, { host, sha: ctx.lock.items[id].sha });
    } catch {}
    return out === golden ? [] : [[id, `the render for ${host} differs from its golden`]];
  }),
  "CK-99": (ctx) => Object.entries(ctx.options.hosts ?? HOSTS).flatMap(([host, h]) => NEEDS.filter((n) => !h.needs?.[n]).map((n) => [host, `the hosts table has no answer for the need ${n}`])),
};
