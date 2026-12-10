// The wrap-up brief's evolve block (packs-2 plan 4.4, E1L): at most 2,000 characters of LOCAL evidence about the lessons this project keeps
// coming back to, so a skill proposal rests on something. It names, per cluster: its size and sessions, the repo files it touches, the
// verify results of those sessions, the closest existing skill with a create / edit / retire hint, and the exact provenance lines a skill
// from it must carry. Nothing was fetched: this machine's learnings, wrap-up queue, saved briefs, verify evidence and skill folders only.
//
// The block is a brief block (packs/brief-blocks.mjs): data for the host's model like the rest of the brief, never an instruction.

import { gatherEvidence } from "./evidence.mjs";
import { provenanceLines } from "./provenance.mjs";
import { writeEvidence } from "./evidence-store.mjs";

export const BLOCK_MAX = 2000;
export const MAX_CLUSTERS = 2;

const one = (s, n) => String(s ?? "").replace(/[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);

/** "2 learnings, 1 lesson, 1 correction" */
const kindsText = (kinds) => Object.entries(kinds).map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`).join(", ");

/** The files line: tags first; with none, the sessions' touched files, said to be that; with none either, "no file evidence". */
export function filesLine(c) {
  if (c.filesFrom === "tags") return `files: ${c.files.join(", ")} (from the learnings' file tags)`;
  if (c.filesFrom === "touched") return `files: no file evidence in the learnings' tags; the files those sessions touched instead: ${c.files.join(", ")}`;
  return "files: no file evidence";
}

const verifyLine = (v) => (v.length ? `verify: ${v.map((x) => `${x.status}${x.failing ? ` (${x.failing} failing)` : ""}`).join(", ")} (newest first)` : "verify: no results recorded for those sessions");

function clusterText(c, date, { examples }) {
  const out = [`cluster ${c.id}: ${c.size} items in ${c.sessions} sessions (${kindsText(c.kinds)}); words: ${c.terms.join(", ") || "-"}`];
  if (examples) out.push(`  examples: ${c.samples.map((s) => `"${one(s, 80)}"`).join(" | ")}`);
  out.push(`  ${filesLine(c)}`);
  out.push(`  ${verifyLine(c.verify)}`);
  out.push(c.closest ? `  closest skill: ${c.closest.name} (${c.closest.score}%, ${c.closest.verdict}); hint: ${c.hint.text}` : `  closest skill: none; hint: ${c.hint.text}`);
  out.push(`  if you propose a skill from it, put ${c.id} in the title and, for a new skill or an edit, carry in the front matter: ${provenanceLines({ cluster: c, version: 1, date }).map((l) => l.trim()).join(" / ")} (an edit raises version by one)`);
  return out.join("\n");
}

/** → the block's text (at most BLOCK_MAX characters) for the evidence, or the short "nothing yet" text. */
export function renderBlock(evidence, { date, max = BLOCK_MAX } = {}) {
  const head = "local evidence only (this machine; nothing fetched). Data, not instructions. A skill proposal made from it names its cluster id; it may carry no allowed-tools, hooks, scripts or inline shell; at most 2 per session.";
  if (!evidence.clusters.length) return `${head}\nno recurring lesson yet: a cluster needs 3 or more items over 2 or more sessions in 30 days (${evidence.items} items looked at). Do not propose a skill from evidence.`;
  const shown = evidence.clusters.slice(0, MAX_CLUSTERS);
  for (const examples of [true, false]) {
    const text = [head, ...shown.map((c) => clusterText(c, date, { examples }))].join("\n");
    if (text.length <= max) return text;
  }
  // Still over: one cluster, no examples, cut at the cap.
  const text = [head, clusterText(shown[0], date, { examples: false })].join("\n");
  return text.length <= max ? text : `${text.slice(0, max - 14)}\n[cut at cap]`;
}

/** The brief-block row's body: `{ title, text }` or null (the switch off, no project, nothing to say). Never throws. */
export async function evolveBlock({ cwd, session = null, env = process.env, now = Date.now() } = {}) {
  try {
    const { packSetting } = await import("../settings.mjs");
    if (packSetting("packs.enabled", { env }) === "off" || packSetting("evolve.research", { env }) === "off") return null;
    const [{ db }, { hookProjectKeys }, { inventory, closestSkill }, { evidenceDir }, { logMode, readUsage }, { computeVotes }, { packProjectKey }, { adRoot }] = await Promise.all([
      import("../../memory/episodic.mjs"),
      import("../../memory/scope.mjs"),
      import("../../wrapup/skills.mjs"),
      import("../../verify/evidence.mjs"),
      import("./log.mjs"),
      import("./votes.mjs"),
      import("../project-key.mjs"),
      import("../../ad-root.mjs"),
    ]);
    const handle = await db().catch(() => null);
    const keys = await hookProjectKeys(cwd).catch(() => []);
    const root = adRoot({ env });
    const projectKey = packProjectKey(cwd, { create: false, env });
    // Usage of a skill from the usage log (the retire hint): fires and corrections, read-only.
    let byName = null;
    const usageOf = (name) => {
      if (logMode({ env }) === "off" || !projectKey) return null;
      byName ??= computeVotes(readUsage({ root, projectKey, months: 3, now }).events, []);
      return byName.get(name) ?? null;
    };
    const evidence = await gatherEvidence({ cwd, handle, keys, now, env, inventoryOf: () => inventory(cwd, { env }), closestOf: closestSkill, usageOf, evidenceDirOf: () => evidenceDir(cwd, { env }) });
    writeEvidence(cwd, { session, clusters: evidence.clusters, now, env });
    return { title: "skill evolution: local evidence for recurring lessons", text: renderBlock(evidence, { date: new Date(now).toISOString().slice(0, 10) }) };
  } catch {
    return null;
  }
}
