// `catalog stats`: what the usage log says of this project. Read-only. A typed use of an installed
// item is not logged twice: it is read from the skill usage log, by the installed name.
import { bareName, logMode, readUsage } from "../../packs/evolve/log.mjs";
import { listInstalls, nameOf } from "./installed.mjs";
import { RANK_WINDOW_S, readEvents } from "./usage.mjs";

const SHOWN = 30;
const share = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "-");
const some = (ids) => `${ids.slice(0, SHOWN).join(", ")}${ids.length > SHOWN ? ` (+${ids.length - SHOWN} more)` : ""}`;

export function statsText(ctx, { days = 90, now = Date.now() } = {}) {
  const since = Math.floor(now / 1000) - days * 86_400;
  const events = ctx.key ? readEvents(ctx.root, ctx.key, since) : [];
  const searches = events.filter((r) => r.e === "search" || r.e === "empty");
  const empty = events.filter((r) => r.e === "empty").length;
  const loads = events.filter((r) => r.e === "get");
  const followed = searches.filter((s) => loads.some((g) => g.t >= s.t && g.t - s.t <= RANK_WINDOW_S)).length;
  const ranked = loads.filter((g) => g.rk);
  // Text that came with a search was not asked for: neither a load, nor proof that the item is never used.
  const shown = searches.filter((s) => s.id);

  const installs = listInstalls(ctx).filter((i) => i.form === "skill" || i.form === "agent");
  const fired = new Set(
    ctx.key ? readUsage({ root: ctx.root, projectKey: ctx.key, months: 13, now }).events.filter((r) => r.k === "fire" && r.t >= since).map((r) => bareName(r.skill)) : [],
  );
  const used = new Set([...loads.map((g) => g.id), ...installs.filter((i) => fired.has(nameOf(i))).map((i) => i.id)]);
  const reviewed = ctx.index.rows.filter((r) => r.status === "accepted").map((r) => r.id);
  const seen = new Set(shown.map((s) => s.id));
  const never = reviewed.filter((id) => !used.has(id) && !seen.has(id)).sort();
  const here = [...new Set(installs.filter((i) => !used.has(i.id) && !fired.has(nameOf(i))).map(nameOf))].sort();

  return [
    `catalog stats (this project, last ${days} days)`,
    ...(logMode({ env: ctx.env }) === "off" ? ["the usage log is off (evolve.log or packs.enabled): nothing new is counted"] : []),
    `searches: ${searches.length} (${(searches.length / days).toFixed(1)} a day); loads: ${loads.length}; installs: ${events.filter((r) => r.e === "install").length}`,
    `searches with no confident match: ${empty} (${share(empty, searches.length)}); their words are not kept`,
    `searches that showed the text of a clear match: ${shown.length} (${share(shown.length, searches.length)}), not counted as loads`,
    `loaded after a search: ${share(followed, searches.length)}; of the loads ranked in one, from rank 1: ${share(ranked.filter((g) => g.rk === 1).length, ranked.length)}`,
    ...(here.length ? [`installed, never used: ${some(here)}`] : []),
    `never used in ${days} days: ${never.length} of ${reviewed.length} reviewed items${never.length ? `: ${some(never)}` : ""}`,
  ].join("\n");
}
