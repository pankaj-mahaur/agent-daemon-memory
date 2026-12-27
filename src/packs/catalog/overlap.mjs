// How alike a drafted skill is to a reviewed catalog item: the wrap-up's own score (packs/trigger-score.mjs), over the
// items whose one-line summary is closest. Bounded in time, and any trouble is "no answer": a submit never fails on it.
import { openCatalog } from "../../catalog/runtime/serve.mjs";
import { command } from "../../product.mjs";
import { packSetting } from "../settings.mjs";
import { overlapCoefficient, overlapScore, tokens } from "../trigger-score.mjs";

export const LIMIT_MS = 300;
const CANDIDATES = 20;
/** The kinds an install makes a skill folder of; only these can be adopted by proposal. */
const ADOPTABLE = new Set(["skill", "workflow", "preset"]);

/** → { id, version, score, kind, hint } for the closest item, or null (packs off, no data, too slow). */
export function draftOverlap({ description, body }, { env = process.env, open = openCatalog, now = Date.now } = {}) {
  const start = now();
  const late = () => now() - start > LIMIT_MS;
  try {
    if (packSetting("packs.enabled", { env }) === "off") return null;
    const index = open({ env });
    const words = tokens(description);
    const near = index.rows
      .filter((r) => r.status === "accepted" && r.tier !== "experimental" && ADOPTABLE.has(r.kind))
      .map((row) => ({ row, close: overlapCoefficient(words, tokens(`${row.title} ${row.summary}`)) }))
      .sort((a, b) => b.close - a.close || (a.row.id < b.row.id ? -1 : 1))
      .slice(0, CANDIDATES);
    let best = null;
    for (const { row } of near) {
      if (late()) return null;
      const item = index.item(row.id);
      if (!item) continue;
      const score = overlapScore({ description, body }, { description: item.meta.description ?? item.meta.summary, triggers: item.meta.use_when, body: item.body });
      if (!best || score > best.score) best = { id: row.id, version: row.version, score };
    }
    if (!best || late()) return null;
    return { ...best, kind: "catalog-adopt", hint: `\`${command(`catalog adapt ${best.id}`)}\` writes your own variant of it instead` };
  } catch {
    return null;
  }
}
