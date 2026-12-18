// What the usage log says, as text: `packs skills stats` and the `skills_insights` tool read this. Read-only: it reads the log, the
// index and verify's evidence, and writes nothing.

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { indexAgeMinutes, readIndex } from "../skill-index.mjs";
import { bareName, logMode, readUsage } from "./log.mjs";
import { wrapUntrusted } from "../untrusted.mjs";
import { computeVotes, readVerifyRuns } from "./votes.mjs";

/** → the numbers: { mode, indexed, indexAgeMin, events, bad, skills: [{ skill, fires, ..., votes }] }. Never throws. */
export async function skillStats({ cwd, env = process.env, now = Date.now(), days = 90, skill = null } = {}) {
  const root = adRoot({ env });
  const mode = logMode({ env });
  const out = { mode, project: null, indexed: 0, indexAgeMin: null, events: 0, bad: 0, since: null, hidden: 0, skills: [] };
  try {
    const projectKey = packProjectKey(cwd, { create: false, env });
    out.project = projectKey;
    if (!projectKey) return out;
    const idx = readIndex({ root, projectKey });
    out.indexed = idx?.skills?.length ?? 0;
    out.indexAgeMin = indexAgeMinutes(idx, now);
    const months = Math.max(1, Math.min(12, Math.ceil(days / 28) + 1));
    const u = readUsage({ root, projectKey, months, now });
    const cutoff = Math.floor(now / 1000) - days * 86_400;
    const events = u.events.filter((e) => e.t >= cutoff && (!skill || e.skill === skill));
    out.events = events.length;
    out.bad = u.bad;
    out.since = events.length ? new Date(Math.min(...events.map((e) => e.t)) * 1000).toISOString().slice(0, 10) : null;
    let runs = [];
    try {
      const { evidenceDir } = await import("../../verify/evidence.mjs");
      runs = readVerifyRuns({ evidenceDir: evidenceDir(cwd, { env }) });
    } catch {
      runs = [];
    }
    const by = computeVotes(events, runs);
    out.skills = [...by.entries()]
      .map(([name, c]) => ({ skill: name, ...c, verifyPassRate: c.green + c.red ? Math.round((c.green / (c.green + c.red)) * 100) : null }))
      .sort((a, b) => b.fires - a.fires || b.misses - a.misses || (a.skill < b.skill ? -1 : 1));
    // Only names the index knows are shown (a made-up name in an old or forged log line is not a skill of this project).
    const known = new Set((idx?.skills ?? []).map((k) => bareName(k.name)));
    out.hidden = out.skills.filter((k) => !known.has(bareName(k.skill))).length;
    out.skills = out.skills.filter((k) => known.has(bareName(k.skill)));
  } catch {
    // an unreadable log reads as empty
  }
  return out;
}

const pct = (v) => (v === null ? "n/a" : `${v}%`);

/** The text of the stats. `limit` skills at most. */
export function renderStats(s, { limit = 25 } = {}) {
  const lines = [];
  if (s.mode === "off") lines.push("skill usage log: off (evolve.log=off): nothing is recorded; turn it on with `packs config evolve.log=on`.");
  else lines.push(`skill usage log: ${s.mode === "snippets" ? "on, with prompt snippets" : "on (hashes and skill names only)"}; stored on this machine, outside the repository.`);
  if (!s.project) {
    lines.push("this folder is not a project ad knows yet: no log to read.");
    return lines.join("\n");
  }
  lines.push(`skill index: ${s.indexed} skill${s.indexed === 1 ? "" : "s"}${s.indexAgeMin === null ? " (not built yet: it is built at session start)" : `, built ${s.indexAgeMin} min ago (skills added since then are not seen for miss detection until the next session)`}`);
  if (!s.events) {
    lines.push("no skill activity recorded yet.");
    return lines.join("\n");
  }
  lines.push(`since ${s.since}: ${s.events} records${s.bad ? ` (${s.bad} unreadable lines skipped)` : ""}. Fires count the Skill tool, typed /skill and SKILL.md reads (reads need a Claude Code with the hook if-filter and its fixed Read patterns, 2.1.176 or later: packs status says what yours does); Codex shows typed $name only.`);
  lines.push("skill | fires (tool/slash/read) | misses | corrections | verify pass | votes (+/-)");
  // The names come from skill folders and the log: they are data, shown under the plugin's fixed header and screened like any recorded text.
  const rows = {};
  for (const [i, k] of s.skills.slice(0, limit).entries()) rows[`s${String(i + 1).padStart(2, "0")}`] = `${k.skill} | ${k.fires} (${k.tool}/${k.slash}/${k.read}) | ${k.misses} | ${k.corrections} | ${pct(k.verifyPassRate)} | ${k.net >= 0 ? "+" : ""}${k.net} (+${k.up}/-${k.down})`;
  if (Object.keys(rows).length) lines.push(wrapUntrusted("map", rows, { maxChars: 4000, perField: 240 }));
  if (s.skills.length > limit) lines.push(`… ${s.skills.length - limit} more skills`);
  if (s.hidden) lines.push(`${s.hidden} logged name${s.hidden === 1 ? " is" : "s are"} not shown: not a skill in this project's index.`);
  lines.push("A miss: the prompt scored high against the skill's description and the skill did not fire (a lexical proxy). A vote is computed when read: a fire with no correction in 3 turns and a green verify run is +1; a correction or a red run is -1.");
  return lines.join("\n");
}
