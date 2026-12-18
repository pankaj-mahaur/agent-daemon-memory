// Retire proposals come from votes, and only from votes (packs-2 plan 4.4, E4). A `skill-retire` proposal is accepted at submit only when one
// of these rules says the skill has earned it; the model's opinion that a skill is "unused, failing or overlapping" is not one of them:
//
//   votes      5 or more fires in the last 90 days with a net negative vote (votes.mjs: a fire followed by a correction or a red verify run is -1,
//              one followed by a green verify run is +1)
//   unused     no fire in the last 90 days, by a log that has been running that long (it holds a record older than 90 days and one from the last
//              90 days) and a skill file that old
//   code-gone  a project skill that names repository paths in backticks, none of which exists any more
//
// Nothing here retires anything: the proposal is still a pending record the user applies in their own review (the skill is moved to an archive,
// never deleted), and it is refused here only when no rule applies. Synchronous, Node-only, no model, no network.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { evidenceDir } from "../../verify/evidence.mjs";
import { skillsDir } from "../../wrapup/skills.mjs";
import { packProjectKey } from "../project-key.mjs";
import { packSetting } from "../settings.mjs";
import { bareName, readUsage } from "./log.mjs";
import { computeVotes, readVerifyRuns } from "./votes.mjs";

export const RETIRE_MIN_FIRES = 5;
export const RETIRE_DAYS = 90;
const DAY_S = 86_400;
const MAX_PATHS = 40;

const refuse = (why) => ({ ok: false, why: String(why).slice(0, 200) });

const FILE_EXT = /\.(?:mjs|cjs|js|jsx|ts|tsx|py|go|rs|java|kt|rb|php|c|cc|cpp|h|hpp|cs|swift|json|ya?ml|toml|md|sql|sh)$/i;

/** The repository paths a skill's text names in backticks: relative, inside the repository, at most MAX_PATHS. */
export function namedPaths(text) {
  const out = new Set();
  for (const m of String(text ?? "").matchAll(/`([^`\n]{2,120})`/g)) {
    const t = m[1].trim();
    if (/\s|:\/\/|^[~/\\.]|[*?<>${}|]|\.\./.test(t) || /^[A-Za-z]:/.test(t)) continue;
    if (!(t.includes("/") || FILE_EXT.test(t))) continue;
    if (!(t.endsWith("/") || FILE_EXT.test(t))) continue;
    out.add(t);
    if (out.size >= MAX_PATHS) break;
  }
  return [...out];
}

/**
 * Does a rule say this skill may be retired? → { ok: true, rule, detail } or { ok: false, why }.
 *   name, scope, file   the skill (`file` is its SKILL.md)
 *   cwd, env, now       the project, the environment, the clock
 */
export function retireVerdict({ cwd, env = process.env, name, scope, file, now = Date.now() }) {
  const bare = bareName(name);
  const root = adRoot({ env });
  const projectKey = packProjectKey(cwd, { create: false, env });
  const nowS = Math.floor(now / 1000);
  const cutoff = nowS - RETIRE_DAYS * DAY_S;
  let events = [];
  if (projectKey) {
    try {
      events = readUsage({ root, projectKey, months: 12, now }).events;
    } catch {
      events = [];
    }
  }
  // 1. votes
  const recent = events.filter((e) => e.t >= cutoff && bareName(e.skill) === bare);
  let runs = [];
  try {
    runs = readVerifyRuns({ evidenceDir: evidenceDir(cwd, { env }) });
  } catch {
    runs = [];
  }
  const mine = computeVotes(recent, runs).get(bare);
  if (mine && mine.fires >= RETIRE_MIN_FIRES && mine.net < 0) return { ok: true, rule: "votes", detail: `${mine.fires} fires in ${RETIRE_DAYS} days, net vote ${mine.net}` };
  // 2. unused
  let ageOk = false;
  try {
    ageOk = now - fs.statSync(file).mtimeMs > RETIRE_DAYS * DAY_S * 1000;
  } catch {
    ageOk = false;
  }
  const logRunning = events.some((e) => e.t < cutoff) && events.some((e) => e.t >= cutoff);
  if (ageOk && logRunning && !recent.some((e) => e.k === "fire")) return { ok: true, rule: "unused", detail: `no fires in ${RETIRE_DAYS} days` };
  // 3. the covered code is gone (a project skill only: a user skill covers no one repository)
  if (scope === "project") {
    let text = "";
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      text = "";
    }
    const paths = namedPaths(text);
    const here = path.resolve(cwd);
    const present = paths.filter((p) => {
      const abs = path.resolve(here, p);
      return (abs === here || abs.startsWith(here + path.sep)) && fs.existsSync(abs);
    });
    if (paths.length > 0 && present.length === 0) return { ok: true, rule: "code-gone", detail: `none of the ${paths.length} repository paths it names exists now` };
  }
  return { ok: false, why: `no retire rule applies to ${String(name).slice(0, 40)}: it takes ${RETIRE_MIN_FIRES} or more fires with a net negative vote in ${RETIRE_DAYS} days, no fires in ${RETIRE_DAYS} days, or the code it covers gone` };
}

/**
 * The judgement for one proposal. With the packs off there is no usage log to read (nothing is recorded, nothing can be trusted), so no vote
 * rule can be shown to hold and a retire is refused; it is not waved through because the switch moved.
 */
function judge({ cwd, env, p, hit }) {
  if (packSetting("packs.enabled", { env }) === "off") return refuse("the packs are off, so the retire rules cannot be checked: turn packs on, or retire the skill by hand");
  const v = retireVerdict({ cwd, env, name: p.target, scope: hit.scope, file: hit.file, now: Date.now() });
  return v.ok ? null : refuse(v.why);
}

function resolve(ctx, r) {
  const p = r?.p ?? ctx.p;
  if (p.kind !== "skill-retire") return null;
  const hit = ctx.inv?.find((x) => x.name === p.target && (!p.scope || x.scope === p.scope)) ?? ctx.inv?.find((x) => x.name === p.target);
  if (!hit?.file) return null; // (the kind's own resolver already refused a skill that is not there)
  return judge({ cwd: ctx.cwd, env: ctx.env ?? process.env, p, hit });
}

/** At apply: the rules again, on the log and the files as they are now (a skill that fired since, or a path that came back, no longer qualifies). */
function beforeApply(ctx) {
  const p = ctx.p;
  if (p.kind !== "skill-retire") return null;
  if (p.scope !== "project" && p.scope !== "user") return refuse("a retire proposal names no skill folder");
  const file = path.join(skillsDir(p.scope, ctx.cwd, ctx.env ?? process.env), String(p.target), "SKILL.md");
  if (!fs.existsSync(file)) return null; // (the apply itself reports a skill that is gone)
  return judge({ cwd: ctx.cwd, env: ctx.env ?? process.env, p, hit: { scope: p.scope, file } });
}

export const retireKind = Object.freeze({ augment: Object.freeze(["skill-retire"]), resolve, beforeApply });
