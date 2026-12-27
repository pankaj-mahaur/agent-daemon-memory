// CK-90 to CK-93, CK-95 to CK-97 and CK-99. The sibling-steal half of CK-91 and the bench of CK-92
// need the built index, so scripts/catalog-eval.mjs runs them; some others run only their plainest case.
import { HOSTS, NEEDS } from "../runtime/hosts.mjs";
import { overlapCoefficient, overlapScore, tokens } from "../../packs/trigger-score.mjs";
import { renderSkillMd } from "./render.mjs";
import { SKILL_LIKE } from "./schema.mjs";
import { arr, obj, perItem, pick, str, textsOf } from "./lint-common.mjs";

/** Gates of the retrieval bench: thresholds.json may raise them, never lower them. */
export const FLOORS = { hit_at_1: [0.7, "min"], recall_at_5: [0.9, "min"], harmful_sibling_rate: [0.15, "max"], no_answer_precision: [0.85, "min"] };

/** The lowest beta gate of the metrics that may have one. Every other metric is held to its stable gate in a beta too. */
export const BETA_FLOORS = { hit_at_1: 0.66, recall_at_5: 0.85 };

/** The first step of `history` and then `gate` that is looser than the one before it, as { from, to }, or undefined. */
function looserStep(history, gate, way) {
  const steps = [...arr(history).map((h) => h?.gate), gate].filter((g) => typeof g === "number");
  const at = steps.findIndex((g, i) => i > 0 && (way === "min" ? g < steps[i - 1] : g > steps[i - 1]));
  return at < 0 ? undefined : { from: steps[at - 1], to: steps[at] };
}

/**
 * A gate only tightens: each metric keeps `history`, oldest first, of the gates it had. -> [{ name,
 * from, to }] for every step, the current gate included, that loosened one.
 */
export function loosenedGates(thresholds) {
  return Object.entries(FLOORS).flatMap(([name, [, way]]) => {
    const { gate, history } = obj(thresholds?.[name]);
    const step = looserStep(history, gate, way);
    return step ? [{ name, ...step }] : [];
  });
}

/**
 * What is wrong with the beta gates of thresholds.json, as [{ name, message }]. A metric's `beta` is { gate, date,
 * reason, history }: what a prerelease is held to in place of the stable gate, never above it and, like it, never loosened.
 */
export function betaFindings(thresholds) {
  return Object.keys(FLOORS).flatMap((name) => {
    const metric = obj(thresholds?.[name]);
    if (metric.beta === undefined) return [];
    if (!Object.hasOwn(BETA_FLOORS, name)) return [{ name, message: "has no beta gate: a prerelease is held to the stable one" }];
    const { gate, date, reason, history } = obj(metric.beta);
    if (typeof gate !== "number") return [{ name, message: "a beta gate needs a number, gate" }];
    const step = looserStep(history, gate, "min");
    return [
      [gate <= metric.gate, `beta gate ${gate} is above the stable gate ${metric.gate}`],
      [gate >= BETA_FLOORS[name], `beta gate ${gate} is looser than ${BETA_FLOORS[name]}`],
      [!step, `beta gate ${step?.to} is looser than the ${step?.from} it was`],
      [arr(history).at(-1)?.gate === gate, "a beta gate is the last history row of its own"],
      [str(reason).trim(), "a beta gate needs a reason"],
      [/^\d{4}-\d{2}-\d{2}$/.test(date), "a beta gate needs a date YYYY-MM-DD"],
    ].filter(([holds]) => !holds).map(([, message]) => ({ name, message }));
  });
}

/** Cases a trigger set holds by class: [fewest, most, find, not, near-miss]. */
export const classOf = (m, typed) => {
  if (m.tier === "core" || (m.tier === "curated" && typed)) return [20, 20, 10, 10, 8];
  return m.tier === "experimental" ? [4, 30, 2, 2, 1] : [6, 30, 4, 2, 1];
};

const asSkill = (i) => ({ description: str(i.meta.description) ?? "", triggers: arr(i.meta.use_when), body: i.body ?? "" });
const wordsOf = (i) => {
  const s = asSkill(i);
  return { own: new Set(tokens(s.description)), all: new Set(tokens(`${s.description} ${s.triggers.join(" ")}`)) };
};
/** The same number wrap-up uses for "this draft repeats an item", in its higher direction. */
const wrapupScore = (a, b) => {
  // The body part is at most 0.4, so under a third of shared trigger words the score stays under 0.6.
  if (Math.max(overlapCoefficient(a.own, b.all), overlapCoefficient(b.own, a.all)) < 1 / 3) return 0;
  return Math.max(overlapScore(asSkill(a.i), asSkill(b.i)), overlapScore(asSkill(b.i), asSkill(a.i)));
};

export const LATER_RULES = {
  // Two items a model would confuse: by their descriptions, or by the wrap-up overlap score over the
  // trigger words and the body. Near-duplicate bodies are not compared yet.
  "CK-90": (ctx) => {
    const words = ctx.items.filter((i) => str(i.meta.description)).map((i) => ({ i, set: new Set(tokens(i.meta.description)), ...wordsOf(i) }));
    const hits = [];
    for (let a = 0; a < words.length; a++) {
      for (let b = a + 1; b < words.length; b++) {
        const [x, y] = [words[a], words[b]];
        let shared = 0;
        for (const w of x.set) if (y.set.has(w)) shared++;
        const declared = arr(x.i.meta.siblings).some((s) => obj(s).id === y.i.id);
        const pair = [x.i.id, y.i.id];
        const s1 = wrapupScore(x, y);
        const score = `overlap score ${s1.toFixed(2)} with ${y.i.id}`;
        if (!declared && s1 >= 0.7) hits.push([x.i.id, `${score}: declare them siblings or merge`, "fail", pair]);
        else if (!declared && s1 >= 0.6) hits.push([x.i.id, `${score}: close to a sibling`, "warn", pair]);
        else if (declared && s1 >= 0.9) hits.push([x.i.id, `${score}: that close is one item, merge them`, "warn", pair]);
        // By its definition, d is only counted when at least 5 words are shared.
        if (shared < 5) continue;
        const d = overlapCoefficient(x.set, y.set);
        if (d < 0.45) continue;
        const same = x.i.meta.category === y.i.meta.category;
        const say = `description overlap ${d.toFixed(2)} with ${y.i.id}`;
        if (same && d >= 0.7) hits.push([x.i.id, `${say}: rewrite one or merge`, "fail", pair]);
        else if (same && !declared) hits.push([x.i.id, `${say}: declare them siblings`, "fail", pair]);
        else if (d >= 0.7) hits.push([x.i.id, `${say}, across categories`, "warn", pair]);
      }
    }
    return hits;
  },
  // Case counts, and the form of eval-exempt.json; the sibling-steal run over search() is catalog-eval's.
  "CK-91": (ctx) => {
    const typed = new Set(ctx.bundles.flatMap((b) => arr(b.bundle.members).filter((m) => !m?.on_demand).map((m) => m?.id)));
    const counted = perItem((item, add) => {
      if (!item.trigger) return;
      const cases = arr(item.trigger.cases).map(obj);
      const [fewest, most, find, not, near] = classOf(item.meta, SKILL_LIKE.includes(item.meta.kind) && typed.has(item.id));
      const count = (test) => cases.filter(test).length;
      const got = [cases.length, count((c) => c.expect === "find"), count((c) => c.expect === "not"), count((c) => c.expect === "not" && c.style === "near-miss")];
      if (got[0] < fewest || got[0] > most || got[1] < find || got[2] < not || got[3] < near) {
        add(`trigger set has ${got[0]} cases (${got[1]} find, ${got[2]} not, ${got[3]} near-miss); this item needs ${fewest} to ${most} (${find}, ${not}, ${near})`);
      }
    })(ctx);
    return [...pick(ctx.treeHits, "CK-91"), ...counted];
  },
  "CK-92": (ctx) => [
    ...Object.entries(FLOORS).flatMap(([name, [floor, way]]) => {
      const gate = ctx.options.thresholds?.[name]?.gate;
      const low = typeof gate === "number" && (way === "min" ? gate < floor : gate > floor);
      return low ? [["evals/catalog/thresholds.json", `${name}: gate ${gate} is looser than ${floor}`]] : [];
    }),
    ...loosenedGates(ctx.options.thresholds).map((l) => ["evals/catalog/thresholds.json", `${l.name}: gate ${l.to} is looser than the ${l.from} it was`]),
    ...betaFindings(ctx.options.thresholds).map((f) => ["evals/catalog/thresholds.json", `${f.name}: ${f.message}`]),
  ],
  // The size caps of the shipped data, from the build itself; the listing budget test comes later.
  "CK-93": (ctx) => ctx.built.findings.filter((f) => f.rule === "CK-93").map((f) => [f.id, f.message]),

  // The source half. The built trees, notices and the rest are scripts/release-catalog-check.mjs.
  "CK-95": (ctx) => {
    if (!ctx.options.release) return [];
    const hits = [
      ...ctx.items.filter((i) => i.meta.status === "proposed").map((i) => [i.id, "a proposed item does not ship"]),
      ...ctx.bundles.filter((b) => b.bundle.status === "proposed").map((b) => [b.id, "a proposed bundle does not ship"]),
    ];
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
  // Each canary is { id, host, golden }. The repository's goldens are over invented items, so
  // test/catalog-canaries.test.mjs runs them; a caller may hand some in for its own tree.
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
