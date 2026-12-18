// Local research evidence for the wrap-up brief (packs-2 plan 4.4 E1L, decision D2): what a recurring lesson rests on, read from this
// machine only. Read-only: it SELECTs from the learnings table (the same visibility rules recall uses), reads the wrap-up queue, the
// session briefs and verify's evidence files, and writes nothing. No model, no network (test/evolve-no-network.test.mjs).
//
//   items      accepted learnings (corrections included) and `skill-lesson` candidates, from the last 30 days
//   clusters   evolve/cluster.mjs: 3 or more items over 2 or more sessions
//   files      the repo files a cluster touches. The learnings' file tags FIRST (the `tags` column that `memory_files` searches); wrap-up
//              learnings carry no file tags (spike S7), so with none the sessions' `touched` lists from their briefs stand in, and the
//              block says "no file evidence" so nobody mistakes them for tags
//   verify     verify's evidence files for those sessions (pass / fail, newest first)
//   closest    the closest existing skill (wrapup/skills.mjs `closestSkill`) with a create / edit / retire hint

import fs from "node:fs";
import path from "node:path";
import { clusterItems, WINDOW_DAYS } from "./cluster.mjs";

const DAY = 86_400_000;
const FILE_EXT = /\.(?:mjs|cjs|js|jsx|ts|tsx|py|rb|go|rs|java|kt|php|cs|c|h|cpp|sh|sql|md|mdx|json|ya?ml|toml|css|scss|html|vue|svelte)$/i;
export const MAX_FILES = 8;

/** A tag that names a file in the repo: a path with a slash, or a bare name with a known extension. */
// (Technology names that end like a file, "node.js" and its kin, are not files.)
const TECH_DOT_JS = /^(?:node|next|nuxt|vue|react|express|three|d3|chart|alpine|backbone|ember|socket|moment|lodash|p5|ng|angular)\.js$/i;
export const isFileTag = (t) => typeof t === "string" && t.length <= 200 && !/\s/.test(t) && !/^[a-z]+:\/\//i.test(t) && (t.includes("/") || FILE_EXT.test(t)) && !TECH_DOT_JS.test(t) && !t.startsWith("..") && !path.isAbsolute(t);

/** The file tags of a `tags` column (a JSON array of strings, or null). */
export function fileTags(tagsJson) {
  if (typeof tagsJson !== "string" || !tagsJson) return [];
  try {
    const a = JSON.parse(tagsJson);
    return Array.isArray(a) ? a.filter(isFileTag).map((t) => t.replace(/\\/g, "/").replace(/^\.\//, "")) : [];
  } catch {
    return [];
  }
}

const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const parseSqlTime = (s) => {
  const t = Date.parse(`${String(s).replace(" ", "T")}Z`);
  return Number.isFinite(t) ? t : null;
};

/** Accepted learnings of the last `days` days as cluster items, with their file tags. Read-only. */
export async function learningItems({ handle, keys, now, days = WINDOW_DAYS, limit = 300 }) {
  if (!handle || typeof handle.all !== "function") return [];
  const [{ learningVisibility }, { acceptedSql }] = await Promise.all([import("../../memory/episodic.mjs"), import("../../memory/trust.mjs")]);
  const vis = learningVisibility("", keys, "any");
  // Accepted learnings only (the same rule recall serves by), this project's or accepted globals, from the last `days` days.
  const rows = await handle.all(`SELECT id, session_id, category, text, tags, created_at FROM learnings WHERE ${acceptedSql("learnings")} AND ${vis.sql} AND created_at >= ? ORDER BY created_at DESC LIMIT ?`, [...vis.params, sqlTime(now - days * DAY), limit]);
  return rows
    .map((r) => ({ id: `L${r.id}`, kind: r.category === "correction" ? "correction" : "learning", text: String(r.text ?? ""), session: r.session_id ? String(r.session_id) : null, t: parseSqlTime(r.created_at), files: fileTags(r.tags) }))
    .filter((r) => r.t !== null);
}

/** `skill-lesson` proposals (waiting or applied) of this project's wrap-up queue as cluster items. */
export async function lessonItems({ cwd, now, days = WINDOW_DAYS }) {
  try {
    const { listProposals } = await import("../../wrapup/store.mjs");
    return listProposals(cwd, { kinds: ["skill-lesson"] })
      .filter((p) => (p.status === "pending" || p.status === "applied") && typeof p.append === "string" && Number.isFinite(p.created) && p.created >= now - days * DAY)
      .map((p) => ({ id: `S${p.id}`, kind: "lesson", text: `${p.title ?? ""} ${p.append}`, session: p.session ? String(p.session) : null, t: p.created, files: [] }));
  } catch {
    return [];
  }
}

/** session → the files its brief says the agent touched (from the saved briefs; the 12 newest are kept by the wrap-up loop). */
export async function touchedBySession(cwd) {
  const out = new Map();
  try {
    const { sub, listJson, readJson } = await import("../../wrapup/util.mjs");
    for (const f of listJson(sub(cwd, "briefs"))) {
      const b = readJson(f);
      if (b?.session && Array.isArray(b.touched)) out.set(String(b.session), b.touched.filter((x) => typeof x === "string").slice(0, 25));
    }
  } catch {
    // no briefs saved
  }
  return out;
}

/** Verify's evidence files for the given sessions (raw session ids), newest first: [{ at, status: "green"|"red"|"n/a", failing }]. */
export function verifyRefs({ evidenceDir, sessions, limit = 3 }) {
  const out = [];
  let names = [];
  try {
    names = fs.readdirSync(evidenceDir).filter((n) => n.endsWith(".json")).sort().reverse().slice(0, 100);
  } catch {
    return out;
  }
  for (const n of names) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(evidenceDir, n), "utf8"));
      if (!j?.session || !sessions.has(String(j.session)) || !Array.isArray(j.results)) continue;
      const st = j.results.map((r) => String(r?.status));
      const failing = j.results.reduce((s, r) => s + (Number(r?.counts?.failed) || 0), 0);
      out.push({ at: Number(j.at) || 0, status: st.includes("fail") ? "red" : st.length && st.every((x) => x === "pass") ? "green" : "n/a", failing });
      if (out.length >= limit) break;
    } catch {
      // skip it
    }
  }
  return out;
}

/** The create / edit / retire hint for a cluster, from its closest skill and that skill's usage. */
export function hintFor(closest, usage) {
  if (!closest) return { action: "create", text: "create (skill-new): no skill exists yet" };
  const n = closest.skill.name;
  if (usage && usage.fires >= 5 && usage.corrections * 2 >= usage.fires) return { action: "retire", text: `consider skill-retire or a rewrite of ${n}: ${usage.corrections} corrections in ${usage.fires} fires` };
  if (closest.verdict === "update") return { action: "edit", text: `edit ${n} (skill-update)` };
  if (closest.verdict === "near") return { action: "edit", text: `edit ${n} (skill-update); create only if the topic is clearly different` };
  return { action: "create", text: "create (skill-new): no existing skill is close" };
}

/**
 * The evidence: { clusters: [{ id, size, sessions, kinds, terms, members: [ids], samples, files, filesFrom: "tags"|"touched"|"none", verify, closest, hint }], items }.
 * Every input is optional and absent data reads as empty.
 */
export async function gatherEvidence({ cwd, handle, keys, now = Date.now(), env = process.env, inventoryOf, closestOf, usageOf, evidenceDirOf } = {}) {
  const [learn, lessons, touched] = await Promise.all([learningItems({ handle, keys, now }).catch(() => []), lessonItems({ cwd, now }), touchedBySession(cwd)]);
  const items = [...learn, ...lessons];
  const clusters = clusterItems(items, { now });
  const inv = inventoryOf ? inventoryOf() : [];
  const out = [];
  for (const c of clusters.slice(0, 4)) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const mem = c.members.map((m) => byId.get(m.id)).filter(Boolean);
    const sessions = new Set(mem.map((m) => m.session).filter(Boolean));
    const tagged = [...new Set(mem.flatMap((m) => m.files ?? []))];
    const touchedFiles = [...new Set([...sessions].flatMap((s) => touched.get(s) ?? []))];
    const filesFrom = tagged.length ? "tags" : touchedFiles.length ? "touched" : "none";
    const files = (tagged.length ? tagged : touchedFiles).slice(0, MAX_FILES);
    const text = c.members.map((m) => m.text).join(" ");
    const closest = closestOf && inv.length ? closestOf({ description: c.terms.join(" "), body: text }, inv) : null;
    const usage = closest && usageOf ? usageOf(closest.skill.name) : null;
    out.push({
      id: c.id,
      size: c.members.length,
      sessions: c.sessions,
      kinds: c.kinds,
      terms: c.terms,
      members: c.members.map((m) => m.id),
      samples: c.members.slice(0, 2).map((m) => String(m.text).replace(/\s+/g, " ").trim().slice(0, 90)),
      files,
      filesFrom,
      verify: evidenceDirOf ? verifyRefs({ evidenceDir: evidenceDirOf(), sessions }) : [],
      closest: closest ? { name: closest.skill.name, score: Math.round(closest.score * 100), verdict: closest.verdict } : null,
      hint: hintFor(closest, usage),
    });
  }
  return { clusters: out, items: items.length };
}
