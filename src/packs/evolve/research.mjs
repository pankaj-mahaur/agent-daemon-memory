// The research switch and the checks on a skill proposal that carries web sources (packs-2 plan 4.4, E4). One augment row over the skill kinds:
//
//   validate   a proposal with `sources` is judged by sources.mjs (the switch, the count, the urls, the quotes, the shell) and, like one made from
//              local evidence, may carry no powers (powers.mjs): no allowed-tools, hooks, scripts or inline shell
//   resolve    a change to an existing skill is judged on the file it would leave (powers again, as for a cited cluster)
//
// `validate` runs at submit AND at apply (the record is checked as if it came from outside): a proposal whose research switch has been turned
// down since it was stored is refused when the user tries to apply it. Nothing here fetches, stores or applies anything. A proposal with no
// sources is not touched by this row.

import fs from "node:fs";
import { applyEdits } from "../../wrapup/diff.mjs";
import { packSetting } from "../settings.mjs";
import { powerProblem, resultProblem, addedText } from "./powers.mjs";
import { sourcesProblem } from "./sources.mjs";

const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });

/** The research switch: "off" | "local" | "web". The packs off means off; an unreadable setting reads as the tightest ("off"). */
export function researchMode({ env = process.env } = {}) {
  try {
    if (packSetting("packs.enabled", { env }) === "off") return "off";
    const v = packSetting("evolve.research", { env });
    return v === "web" ? "web" : v === "local" ? "local" : "off";
  } catch {
    return "off";
  }
}

function validate(p, { env = process.env } = {}) {
  if (!Array.isArray(p.sources) || p.sources.length === 0) return null;
  const why = sourcesProblem({ sources: p.sources, mode: researchMode({ env }), added: addedText(p), kind: p.kind });
  if (why) return refuse(why);
  const bad = powerProblem(p);
  return bad ? refuse(bad) : null;
}

function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  if (!Array.isArray(p.sources) || p.sources.length === 0) return null;
  if (p.kind !== "skill-update" && p.kind !== "skill-lesson") return null;
  let base = null;
  try {
    const file = ctx.inv?.find((x) => x.name === p.target)?.file;
    base = file ? fs.readFileSync(file, "utf8") : null;
  } catch {
    base = null;
  }
  const e = base === null ? null : applyEdits(base, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!e?.ok) return refuse("the change cannot be read against the skill's current text");
  const bad = resultProblem(base, e.text);
  return bad ? refuse(bad) : null;
}

export const researchKind = Object.freeze({ augment: Object.freeze(["skill-new", "skill-update", "skill-lesson", "skill-retire"]), validate, resolve });
