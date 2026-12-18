// Adopting an existing architecture doc as the project map (plugin-packs-2 plan 4.3: "lint it, propose a single doc-update that adds the markers, then
// accept"). Deterministic, no model: it adds section markers in front of the headings that already say what a map section says, and changes no
// other text. The planner is pure (text and tracked files in, the proposal out); map/cli (src/packs/cli/map.mjs) runs it, shows the diff and, on the
// user's yes, stores the proposal and applies it through wrap-up's own apply, which seals the result as accepted.
//
//   planAdopt({ text, rel, files })  → { ok: true, rel, kind, proposal, newText, sections } | { ok: false, why }
//
//   docs/architecture.md   a `doc-update` with one edit per marker (the heading line, with the marker line before it)
//   ARCHITECTURE.md        a `doc-new` of docs/architecture.md with the markers added (the root file stays as it is: wrap-up writes docs under
//                          docs/ only; remove the root copy yourself when you want one)
//
// What decides a section: a level-2 heading whose words name one of the five ids, and at least one backticked path in the text under it that is
// a tracked file or folder (that is the anchor). A heading that names an id already taken, or that has no resolvable path, gets no marker: its text
// stays in the section above it. The doc must end up inside the caps (8,000 characters; a doc-new body is at most 6 KB).

import { MAP_DOC, MAX_ANCHORS, MAX_DOC_CHARS, SECTION_IDS, parseMap, pathsInLine, renderMarker } from "./sections.mjs";
import { resolveAnchor } from "./tree.mjs";
import { lintMap } from "./lint.mjs";

const MAX_BODY_BYTES = 6 * 1024;
const MAX_EDITS = 8;

// The first that matches wins, so the narrow ones come first and `modules` (the broad one) last.
const WORDS = [
  ["where-to-change", /\bwhere\b|\bchange\b|\badd(?:ing)? (?:a|an|new)\b|\bextend|\bhow to\b|\brecipe|\bcontribut/i],
  ["entry-points", /\bentry\b|\bstart(?:up|ing)?\b|\bboot|\bcli\b|\bcommand|\bmain\b|\bserver\b|\bendpoint|\broute|\bbin\b/i],
  ["flows", /\bflow|\bpipeline|\blifecycle|\bsequence|\bdata\b|\brequest|\bruntime\b|\bhow it works\b/i],
  ["conventions", /\bconvention|\bstyle\b|\brules?\b|\bprinciple|\bpattern|\bguideline|\bpractice|\bstandard|\btesting\b|\bdecision/i],
  ["modules", /\bmodule|\bcomponent|\bstructure|\blayout|\bpackage|\bdirector|\bfolder|\barchitecture|\boverview|\bcode ?base|\bsource\b/i],
];
export const idForHeading = (heading) => WORDS.find(([, re]) => re.test(heading))?.[0] ?? null;

/** The level-2 headings outside code fences: [{ line (0-based index), text, body: [lines until the next H2 or the end] }]. */
function headings(lines) {
  const out = [];
  let fence = false;
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (/^(```|~~~)/.test(t)) fence = !fence;
    if (!fence && /^##\s+\S/.test(raw)) out.push({ line: i, text: raw.replace(/^##\s+/, "").trim(), body: [] });
    else if (out.length) out.at(-1).body.push(raw);
  });
  return out;
}

/** The anchors a block of text supports: the backticked paths that resolve, files before folders, at most MAX_ANCHORS, no path inside another. */
function anchorsOf(bodyLines, files) {
  const found = [];
  for (const l of bodyLines) for (const p of pathsInLine(l)) if (!found.includes(p) && resolveAnchor(files, p).length) found.push(p);
  const kept = found.filter((p) => !found.some((q) => q !== p && q.endsWith("/") && p.startsWith(q)));
  return kept.slice(0, MAX_ANCHORS);
}

export function planAdopt({ text, rel = MAP_DOC, files }) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!files) return { ok: false, why: "git did not answer, so the anchors cannot be checked (is this a git repository?)" };
  if (!src.trim()) return { ok: false, why: `${rel} is empty` };
  const existing = parseMap(src);
  if (existing.sections.length) return { ok: false, why: `${rel} already has section markers: it is a map. Run \`packs map check\`, and \`packs map accept\` to trust it`, already: true };
  if (existing.problems.length) return { ok: false, why: `${rel}: ${existing.problems[0].msg}` };
  if (src.length > MAX_DOC_CHARS) return { ok: false, why: `${rel} is ${src.length} characters; a map is at most ${MAX_DOC_CHARS}. Trim it, or have the agent write a short one (the map command with init)` };
  const lines = src.split("\n");
  const taken = new Set();
  const marks = [];
  for (const h of headings(lines)) {
    if (marks.length >= Math.min(SECTION_IDS.length, MAX_EDITS)) break;
    const id = idForHeading(h.text);
    if (!id || taken.has(id)) continue;
    const anchors = anchorsOf(h.body, files);
    if (!anchors.length) continue;
    // the edit's old text is the heading line: it must be the one place that text appears (an edit is refused when it is not)
    const heading = lines[h.line];
    if (src.split(heading).length - 1 !== 1) continue;
    taken.add(id);
    marks.push({ id, anchors, heading, marker: renderMarker({ id, anchors }) });
  }
  if (!marks.length) return { ok: false, why: `no section of ${rel} has a heading that names a map section (modules, entry points, flows, conventions, where to change) and a \`path\` in backticks that is a tracked file or folder: there is nothing to anchor a section to. Add the paths, or have the agent write a map (the map command with init)` };
  let newText = src;
  for (const m of marks) newText = newText.replace(m.heading, () => `${m.marker}\n${m.heading}`);
  if (newText.length > MAX_DOC_CHARS) return { ok: false, why: `with the markers the doc would be ${newText.length} characters (the cap is ${MAX_DOC_CHARS}): trim it` };
  const lint = lintMap(newText, { files, base: src, claims: "off" });
  if (!lint.ok) return { ok: false, why: `the adopted doc would not pass the map lint: ${lint.problems[0].msg}` };
  const inPlace = rel === MAP_DOC;
  if (!inPlace && Buffer.byteLength(newText) > MAX_BODY_BYTES) return { ok: false, why: `${rel} is over 6 KB, which is the most a new doc proposal can hold: trim it, or move it to ${MAP_DOC} yourself and adopt that` };
  const base = { title: `Adopt ${rel} as the project map`, why: `adds ${marks.length} section marker${marks.length === 1 ? "" : "s"} (${marks.map((m) => m.id).join(", ")}); no other text changes`, confidence: 1, evidence: [], target: MAP_DOC };
  const proposal = inPlace ? { ...base, kind: "doc-update", edits: marks.map((m) => ({ old: m.heading, new: `${m.marker}\n${m.heading}` })) } : { ...base, kind: "doc-new", body: newText };
  return { ok: true, rel, kind: proposal.kind, proposal, newText, oldText: src, sections: marks.map((m) => ({ id: m.id, anchors: m.anchors })) };
}
