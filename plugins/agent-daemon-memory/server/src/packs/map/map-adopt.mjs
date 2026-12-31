// Adopting an existing architecture doc as the project map (plugin-packs-2 plan 4.3). Deterministic, no model: it adds section markers in front of
// the headings that already say what a map section says, and changes no other text. planAdopt is pure (text and tracked files in, the new text out);
// `packs map adopt` (src/packs/cli/map.mjs) writes it.
//
//   planAdopt({ text, rel, files })  → { ok: true, rel, newText, oldText, sections } | { ok: false, why }
//
// ARCHITECTURE.md becomes a new docs/architecture.md with the markers added; the root file stays as it is.
//
// What decides a section: a level-2 heading whose words name one of the five ids, and at least one path in the text under it that is a tracked
// file or folder. A heading that says modules or structure outright wins over a broad one ("Overview", "Architecture"), wherever it stands. A
// heading that names an id already taken, or that has no resolvable path, gets no marker: its text stays in the section above it. The anchors are
// every path the whole section names, up to the next marker, so a change to any of them shows as drift; more than MAX_ANCHORS are folded into
// the folders they share. The doc must end up inside the caps (8,000 characters).

import { MAP_DOC, MAX_ANCHORS, MAX_DOC_CHARS, SECTION_IDS, cleanPath, parseMap, pathsInLine, renderMarker } from "./sections.mjs";
import { resolveAnchor } from "./tree.mjs";
import { lintMap } from "./lint.mjs";

// The first that matches wins, so the narrow ones come first and `modules` (the broad one) last.
const WORDS = [
  ["where-to-change", /\bwhere\b|\bchange\b|\badd(?:ing)? (?:a|an|new)\b|\bextend|\bhow to\b|\brecipe|\bcontribut/i],
  ["entry-points", /\bentry\b|\bstart(?:up|ing)?\b|\bboot|\bcli\b|\bcommand|\bmain\b|\bserver\b|\bendpoint|\broute|\bbin\b/i],
  ["flows", /\bflow|\bpipeline|\blifecycle|\bsequence|\bdata\b|\brequest|\bruntime\b|\bhow it works\b/i],
  ["conventions", /\bconvention|\bstyle\b|\brules?\b|\bprinciple|\bpattern|\bguideline|\bpractice|\bstandard|\btesting\b|\bdecision/i],
  ["modules", /\bmodule|\bcomponent|\bstructure|\blayout|\bpackage|\bdirector|\bfolder|\barchitecture|\boverview|\bcode ?base|\bsource\b/i],
];
export const idForHeading = (heading) => WORDS.find(([, re]) => re.test(heading))?.[0] ?? null;
/** `modules` by a broad word only: such a section is taken when no other heading names the modules. */
const NAMES_MODULES = /\bmodule|\bcomponent|\bstructure|\blayout|\bpackage|\bdirector|\bfolder/i;
const isBroad = (h) => h.id === "modules" && !NAMES_MODULES.test(h.text);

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

/** The paths a line names: the backticked ones, and any other word with a slash (a link's target, a folder tree in a code block). */
const pathWords = (line) => [...pathsInLine(line), ...(line.match(/[\w@.][\w@.+/-]*\/[\w@.+/-]*/g) ?? []).map((w) => cleanPath(w.replace(/^(?:\.{1,2}\/)+/, "").replace(/[.,;:]+$/, ""))).filter(Boolean)];
/** No path inside another one of the list. */
const outermost = (list) => list.filter((p) => !list.some((q) => q !== p && q.endsWith("/") && p.startsWith(q)));
const parentOf = (p) => p.replace(/[^/]*\/?$/, "");

/** The anchors a block of text supports: every path it names that is tracked (a folder ends in a slash), none inside another. */
function anchorsOf(lines, files) {
  const found = [];
  for (const l of lines) for (const p of pathWords(l)) {
    if (!resolveAnchor(files, p).length) continue;
    const a = files.has(p) ? p : `${p.replace(/\/+$/, "")}/`;
    if (!found.includes(a)) found.push(a);
  }
  let kept = outermost(found);
  // Too many for one marker: the deepest folder two or more of them share stands for those, so that none is left out.
  while (kept.length > MAX_ANCHORS) {
    const parents = kept.flatMap((p) => {
      const up = [];
      for (let d = parentOf(p); d; d = parentOf(d)) up.push(d);
      return up;
    });
    const shared = [...new Set(parents)].filter((d) => parents.filter((x) => x === d).length > 1).sort((a, b) => b.split("/").length - a.split("/").length)[0];
    if (!shared) break;
    kept = outermost([...new Set(kept.map((p) => (p.startsWith(shared) ? shared : p)))]);
  }
  return kept.slice(0, MAX_ANCHORS);
}

export function planAdopt({ text, rel = MAP_DOC, files }) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!files) return { ok: false, why: "git did not answer, so the anchors cannot be checked (is this a git repository?)" };
  if (!src.trim()) return { ok: false, why: `${rel} is empty` };
  const existing = parseMap(src);
  if (existing.sections.length) return { ok: false, why: `${rel} already has section markers: it is a map. \`packs map check\` shows its state`, already: true };
  if (existing.problems.length) return { ok: false, why: `${rel}: ${existing.problems[0].msg}` };
  if (src.length > MAX_DOC_CHARS) return { ok: false, why: `${rel} is ${src.length} characters; a map is at most ${MAX_DOC_CHARS}. Trim it, or have the agent write a short one (the map command with init)` };
  const lines = src.split("\n");
  const named = headings(lines)
    .map((h) => ({ ...h, id: idForHeading(h.text) }))
    .filter((h) => h.id && anchorsOf([h.text, ...h.body], files).length);
  const chosen = named.filter((h) => h === (named.find((x) => x.id === h.id && !isBroad(x)) ?? named.find((x) => x.id === h.id)));
  const marks = chosen.map((h, i) => {
    const anchors = anchorsOf(lines.slice(h.line, chosen[i + 1]?.line ?? lines.length), files);
    return { id: h.id, anchors, line: h.line, marker: renderMarker({ id: h.id, anchors }) };
  });
  if (!marks.length) return { ok: false, why: `no section of ${rel} has a heading that names a map section (modules, entry points, flows, conventions, where to change) and a path under it that is a tracked file or folder: there is nothing to anchor a section to. Add the paths, or have the agent write a map (the map command with init)` };
  const at = new Map(marks.map((m) => [m.line, m.marker]));
  const newText = lines.flatMap((l, i) => (at.has(i) ? [at.get(i), l] : [l])).join("\n");
  if (newText.length > MAX_DOC_CHARS) return { ok: false, why: `with the markers the doc would be ${newText.length} characters (the cap is ${MAX_DOC_CHARS}): trim it` };
  const lint = lintMap(newText, { files, base: src, claims: "off" });
  if (!lint.ok) return { ok: false, why: `the adopted doc would not pass the map lint: ${lint.problems[0].msg}` };
  return { ok: true, rel, newText, oldText: src, sections: marks.map((m) => ({ id: m.id, anchors: m.anchors })) };
}
