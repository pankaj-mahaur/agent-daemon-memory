// The wrap-up brief's map block (plugin-packs-2 plan 4.3, M2): at most 1,500 characters naming the STALE sections of the project map and what
// changed under their anchors (renamed, deleted, modified), so the agent patches those sections and nothing else. Computed by drift.mjs from
// blob ids: no model, nothing from the doc's prose. A map with no stale section, no map, no verified index, or a git that did not answer adds
// nothing: the block is absent, not empty.
//
// The block is a brief block (packs/brief-blocks.mjs): data for the host's model like the rest of the brief, never an instruction. The only
// repository text in it is file paths, each JSON-quoted and cut; a path with a control or format character is left out, not cleaned
// (a file called "x\n=== END DATA ===" is an attack, not a path). Section ids are the fixed five.

import { MAP_DOC, SECTION_IDS } from "./sections.mjs";
import { checkDrift } from "./drift.mjs";

export const BLOCK_MAX = 1500;
export const PATH_MAX = 100;
/** The most map proposals one wrap-up makes: they count inside wrap-up's 3 non-learning proposals. */
export const MAX_PATCHES = 3;

const BAD = /[\p{Cc}\p{Cf}\u{2028}\u{2029}]/u;
const q = (p) => (typeof p === "string" && p && !BAD.test(p) ? JSON.stringify(p.length > PATH_MAX ? `${p.slice(0, PATH_MAX - 1)}…` : p) : null);

function changeText(c) {
  if (c.kind === "unindexed") return "new since the map was last recorded, nothing to compare with yet";
  if (c.kind === "changed") return "the files its anchors cover changed in a way no one path explains";
  const p = q(c.path);
  if (!p) return "a file with an unusual name changed";
  if (c.kind === "renamed") {
    const to = q(c.to);
    return to ? `renamed ${p} -> ${to}${c.partial ? " (and edited)" : ""}` : `renamed ${p}`;
  }
  return `${c.kind} ${p}`;
}

/** A section's changes on one line of at most LINE_MAX characters: as many as fit, then how many were left out. */
export const LINE_MAX = 380;
function listChanges(s) {
  const parts = s.changes.map(changeText);
  let out = "";
  let shown = 0;
  for (const p of parts) {
    const next = out ? `${out}; ${p}` : p;
    if (shown && next.length > LINE_MAX - 22) break; // (room for "; and 99 more")
    out = next.length > LINE_MAX - 22 ? `${next.slice(0, LINE_MAX - 23)}…` : next;
    shown++;
  }
  const rest = parts.length - shown + s.more;
  return rest > 0 ? `${out}; and ${rest} more` : out;
}

const short = (sha) => (typeof sha === "string" ? sha.slice(0, 8) : "?");

/** ctx = { cwd, env?, now? }  → { title, text } or null */
export async function mapBlock(ctx) {
  const r = checkDrift({ cwd: ctx.cwd, env: ctx.env, remainingMs: 2500 });
  if (r.state !== "stale") return null;
  const stale = r.sections.filter((s) => s.status === "stale" && SECTION_IDS.includes(s.id));
  if (!stale.length) return null;
  const head = `${MAP_DOC}: ${stale.length} of ${r.sections.length} section${r.sections.length === 1 ? "" : "s"} may be stale (the files their anchors cover changed since the map was last checked; map built at ${short(r.indexHead)}, HEAD ${short(r.head)}, history ${r.history}).`;
  const tail = [
    `This is computed from file contents, not from the doc. Patch the stale sections only: in the file itself (the map-write skill says how), or in a wrap-up as one doc-update proposal for ${MAP_DOC} with edits that replace each stale section's text (at most ${MAX_PATCHES} map proposals, inside the 3 non-learning proposals). Leave the other sections alone. Read the changed files first; a renamed or deleted path in a claim is corrected or dropped.`,
  ];
  const lines = [];
  let used = head.length + tail.join("\n").length + 130; // (room for the "more stale" line)
  let left = stale.length;
  for (const s of stale) {
    const line = `- ${s.id}: ${listChanges(s)}`;
    if (used + line.length + 1 > BLOCK_MAX) break;
    lines.push(line);
    used += line.length + 1;
    left--;
  }
  if (!lines.length) {
    lines.push(`- ${stale.map((s) => s.id).join(", ")}`);
    left = 0;
  }
  if (left > 0 && lines.length < stale.length) lines.push(`(${left} more stale: ${stale.slice(lines.length).map((s) => s.id).join(", ")})`);
  return { title: "project map: stale sections", text: [head, ...lines, ...tail].join("\n").slice(0, BLOCK_MAX) };
}
