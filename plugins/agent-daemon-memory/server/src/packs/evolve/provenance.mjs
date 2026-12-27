// Provenance of a skill that came from local evidence (packs-2 plan 4.4 E1L; research 04 section 6): which cluster it rests on, how many
// items over how many sessions, when, and a `version` that goes up with every change. Pure text work: no I/O.
//
// The brief hands the agent the exact lines to put in the skill's front matter (provenanceLines). The wrap-up checks (kinds.mjs) then require
// them, and require that a change to an existing skill bumps `version`. A proposal is "evolve-origin" when it cites a cluster id (`ev-` and
// eight hex digits) in its title, reason, body or text: the brief names the id only for clusters the engine found, and the check later
// confirms that the id is real.

export const CITE = /\bev-[0-9a-f]{8}\b/g;
const FM = /^---\r?\n([\s\S]*?)\r?\n---/;

/** The cluster ids a proposal cites, in order, unique. A proposal is a plain object as the wrap-up schema makes it. */
export function citedIds(p) {
  const parts = [p?.title, p?.why, p?.body, p?.append, ...(Array.isArray(p?.edits) ? p.edits.map((e) => e?.new) : [])];
  const seen = new Set();
  for (const t of parts) for (const m of String(t ?? "").matchAll(CITE)) seen.add(m[0]);
  return [...seen];
}

/** The front matter lines the agent copies into a new skill (or the edit that bumps an existing one). */
export function provenanceLines({ cluster, version = 1, date }) {
  return [`version: ${version}`, "metadata:", `  evolve-cluster: ${cluster.id}`, `  evolve-items: ${cluster.size}`, `  evolve-sessions: ${cluster.sessions}`, `  evolve-date: ${date}`];
}

const num = (re, text) => {
  const m = re.exec(text);
  return m ? Number(m[1]) : null;
};

/** What a skill's front matter says: { version, cluster, items, sessions, date } (null for what is absent). */
export function parseProvenance(skillText) {
  const fm = FM.exec(String(skillText ?? ""))?.[1] ?? "";
  return {
    version: num(/^version:[ \t]*["']?(\d+)["']?[ \t]*$/m, fm),
    cluster: /^[ \t]+evolve-cluster:[ \t]*["']?(ev-[0-9a-f]{8})["']?[ \t]*$/m.exec(fm)?.[1] ?? null,
    items: num(/^[ \t]+evolve-items:[ \t]*["']?(\d+)["']?[ \t]*$/m, fm),
    sessions: num(/^[ \t]+evolve-sessions:[ \t]*["']?(\d+)["']?[ \t]*$/m, fm),
    date: /^[ \t]+evolve-date:[ \t]*["']?(\d{4}-\d{2}-\d{2})["']?[ \t]*$/m.exec(fm)?.[1] ?? null,
  };
}

/**
 * A skill that already has `metadata` (an installed catalog copy does) takes the evolve- lines into that block: a second
 * `version` or `metadata` key would leave which one counts to whoever reads the file.
 */
function twiceProblem(skillText) {
  const fm = FM.exec(String(skillText ?? ""))?.[1] ?? "";
  return ["version", "metadata"].some((key) => (fm.match(new RegExp(`^${key}:`, "gm"))?.length ?? 0) > 1) ? "the front matter keeps one `version` and one `metadata` key: merge the evolve- lines into the block that is there" : null;
}

/** A new skill's provenance against the cluster it cites: → null when fine, else why not. */
export function newSkillProblem(body, cluster) {
  const twice = twiceProblem(body);
  if (twice) return twice;
  const p = parseProvenance(body);
  if (p.version === null || p.version < 1) return "an evolve skill carries `version:` in its front matter (the brief gives the lines)";
  if (p.cluster !== cluster.id) return `the front matter must name the cluster it rests on (metadata evolve-cluster: ${cluster.id})`;
  if (p.items !== cluster.size || p.sessions !== cluster.sessions) return `the provenance must say ${cluster.size} items over ${cluster.sessions} sessions, as the evidence does`;
  if (!p.date) return "the provenance needs evolve-date: YYYY-MM-DD";
  return null;
}

/**
 * A change to an existing skill, judged on the file it LEAVES: the front matter of the result must carry a `version` above the file's own, the
 * cluster id, the item and session counts the evidence says, and a date. (A diff would let a `version:` line in the body or a comment pass.)
 * → null when fine, else why not.
 */
export function updateProblem(baseText, resultText, cluster) {
  const twice = twiceProblem(resultText);
  if (twice) return twice;
  const b = parseProvenance(baseText);
  const r = parseProvenance(resultText);
  if (r.version === null || r.version < 1) return "a change to a skill from evidence raises `version` in its front matter";
  if (b.version !== null && r.version <= b.version) return `version must go up (it was ${b.version})`;
  if (r.cluster !== cluster.id) return `the change must name the cluster (metadata evolve-cluster: ${cluster.id})`;
  if (r.items !== cluster.size || r.sessions !== cluster.sessions) return `the provenance must say ${cluster.size} items over ${cluster.sessions} sessions, as the evidence does`;
  if (!r.date) return "the provenance needs evolve-date: YYYY-MM-DD";
  return null;
}

/** The sentence the review shows after an apply. */
export const provenanceNote = (cluster, id) => `Provenance: ${id ?? cluster.id}${cluster?.size ? `, ${cluster.size} items over ${cluster.sessions} sessions` : ""} (local evidence only).`;
