// The map's lint (plugin-packs-2 plan 4.3): structure, caps and anchors, deterministic, no model. It runs in three places: as the
// `augment` on wrap-up's doc-new and doc-update for docs/architecture.md (an unresolved anchor refuses the proposal, with the reason),
// as `packs map lint`, and in `packs map adopt`.
//
//   lintMap(text, { files, base, claims }) → { ok, problems, notes }
//     files   Map(path -> blobId) of the tracked files (tree.mjs), or null when git could not answer (then anchors cannot be checked: refused)
//     base    the doc as it is now (or null): only what the proposal touches is judged for a section. A section whose text is the same in
//             `base` is left alone (its anchors may have gone stale: that is drift's business, not a reason to refuse an edit elsewhere), and
//             a list line that is already in `base` is not a new claim.
//     anchors "check" (default) | "skip": whether anchors are resolved at all
//     claims  "strict" (default): a new list line needs a backticked path inside its section's anchors that is tracked; "off": not checked
//             (adopt: the user's own words)
//   problems block (ok is false); notes do not.
//
// Codes: doc-size, no-sections, marker-bad, id-unknown, id-duplicate, comment-other (always, whole doc); section-size, anchor-unresolved,
// anchor-no-git, claim-no-anchor, claim-path-untracked (touched sections); note h-stale (a marker's h differs from the tracked files).

import { MAX_DOC_CHARS, MAX_SECTION_TOKENS, claimLines, coveredBy, estTokens, parseMap, safeId, sectionHash } from "./sections.mjs";
import { anchorPairs, resolveAnchor, unresolvedAnchors } from "./tree.mjs";

const norm = (s) => String(s).replace(/\r\n?/g, "\n");

export function lintMap(text, { files = null, base = null, claims = "strict", anchors = "check", requireSections = true } = {}) {
  const src = norm(text);
  const doc = parseMap(src);
  const problems = [...doc.problems];
  const notes = [];
  const add = (code, msg, extra = {}) => problems.push({ code, msg, ...extra });
  if (src.length > MAX_DOC_CHARS) add("doc-size", `the doc is ${src.length} characters; the cap is ${MAX_DOC_CHARS} (trim it)`);
  if (requireSections && doc.sections.length === 0 && !doc.problems.some((p) => p.code === "marker-bad")) add("no-sections", "the doc has no section marker (<!-- map:section id=... anchors=... -->)");
  const old = base == null ? null : parseMap(norm(base));
  const oldText = new Map((old?.sections ?? []).map((s) => [s.id, s.text]));
  const oldLines = new Set(norm(base ?? "").split("\n").map((l) => l.trim()).filter(Boolean));
  for (const sec of doc.sections) {
    const s = { ...sec, id: sec.id, sid: safeId(sec.id) };
    if (oldText.get(s.id) === s.text) continue; // untouched
    const tok = estTokens(s.text);
    if (tok > MAX_SECTION_TOKENS) add("section-size", `section ${s.sid} is about ${tok} tokens; the cap is ${MAX_SECTION_TOKENS}`, { section: s.sid, line: s.line });
    if (anchors === "skip") {
      // structure only (`packs map accept` judges the shape; stale anchors are warnings there)
    } else if (files === null) add("anchor-no-git", `section ${s.sid}: the anchors cannot be checked (this folder is not a git repository, or git did not answer)`, { section: s.sid, line: s.line });
    else {
      const bad = unresolvedAnchors(files, s.anchors);
      if (bad.length) add("anchor-unresolved", `section ${s.sid}: anchor ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? ` (+${bad.length - 3})` : ""} is not a tracked file or folder (git ls-files)`, { section: s.sid, line: s.line, anchors: bad });
      else if (s.h) {
        const h = sectionHash(anchorPairs(files, s.anchors));
        if (h !== s.h) notes.push({ code: "h-stale", section: s.sid, line: s.line, msg: `section ${s.sid}: h=${s.h} differs from the tracked files (${h} now); the plugin's index keeps the true value` });
      }
    }
    if (claims === "off") continue;
    for (const c of claimLines(s)) {
      if (oldLines.has(c.text)) continue; // a line that was there before is not a new claim
      const inside = c.paths.filter((p) => s.anchors.some((a) => coveredBy(p, a)));
      if (!inside.length) {
        add("claim-no-anchor", `section ${s.sid}, line ${c.line}: a list item needs a \`path\` inside the section's anchors (${s.anchors.slice(0, 2).join(", ")}${s.anchors.length > 2 ? ", ..." : ""})`, { section: s.sid, line: c.line });
        continue;
      }
      if (files !== null) {
        const gone = inside.filter((p) => resolveAnchor(files, p).length === 0);
        if (gone.length) add("claim-path-untracked", `section ${s.sid}, line ${c.line}: \`${gone[0]}\` is not a tracked file or folder`, { section: s.sid, line: c.line });
      }
    }
  }
  return { ok: problems.length === 0, problems, notes };
}

/** The refusal reason a proposal carries: at most 200 characters (the wrap-up's own cap), the first problems first. */
export function refusalReason(problems, max = 200) {
  const parts = [];
  let used = "map lint: ".length;
  for (const p of problems) {
    const t = p.msg;
    if (parts.length && used + t.length + 2 > max) break;
    parts.push(t);
    used += t.length + 2;
  }
  const more = problems.length - parts.length;
  const text = `map lint: ${parts.join("; ")}${more > 0 ? ` (+${more} more)` : ""}`;
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
