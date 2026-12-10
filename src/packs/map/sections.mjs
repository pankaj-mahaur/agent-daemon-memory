// The project map's file format (plugin-packs-2 plan 4.3): pure text in, data out. No I/O, no git.
//
//   docs/architecture.md is a human-editable doc with up to five sections. Each section starts with a marker line:
//     <!-- map:section id=modules anchors=src/hooks/,src/wrapup/ h=0123456789ab -->
//   id       one of SECTION_IDS, once each
//   anchors  1 to 8 repository paths (a file, or a folder with a trailing slash), comma separated, no spaces
//   h        optional: a sha256 prefix over the sorted `path:blobId` pairs of the anchors when the section was last verified
//            (sectionHash). The plugin keeps the true value in its own index (map-index.mjs); the doc may carry it for humans
//            and for a later drift check. It is never required, because a model cannot compute it and a refused proposal is
//            not retried.
//   A section runs from its marker to the next marker (or the end). Text before the first marker is the doc's preamble.
//   A claim line is a list item. It needs an anchor: a backticked path inside the section's anchors.
//   No other HTML comment is allowed anywhere (a comment is how text hides from a reader).

import { createHash } from "node:crypto";

export const SECTION_IDS = Object.freeze(["modules", "entry-points", "flows", "conventions", "where-to-change"]);
export const MAP_DOC = "docs/architecture.md";
/** The doc's caps (plan section 8): the whole doc in characters, one section in estimated tokens (4 characters a token), the anchors a section names. */
export const MAX_DOC_CHARS = 8000;
export const MAX_SECTION_TOKENS = 600;
export const MAX_ANCHORS = 8;
export const MAX_ANCHOR_CHARS = 120;

/** A section id as it may be printed: one of the five, or `?` (an id in a repo's doc is never shown as written). */
export const safeId = (id) => (SECTION_IDS.includes(id) ? id : "?");

/** Text from a repo made safe to print in a terminal: control, format and bidi characters shown as \u{..} escapes. */
export const printable = (s) => String(s).replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => (c === "\t" ? "    " : `\\u{${c.codePointAt(0).toString(16)}}`));

export const estTokens = (s) => Math.ceil(String(s).length / 4);

const MARKER = /^<!--\s*map:section\s+(.*?)\s*-->$/;
const ANY_COMMENT = /<!--[\s\S]*?-->|<!--/g;
const BULLET = /^\s*(?:[-*+]|\d{1,3}[.)])\s+\S/;
const H12 = /^[0-9a-f]{12}$/;

/** A repository path as an anchor or a claim names it: relative, forward slashes, no `..`, no control characters. → the path, or null. */
export function cleanPath(p) {
  const s = String(p ?? "");
  if (!s || s.length > MAX_ANCHOR_CHARS || /[\u0000-\u001f\u007f\\\s,<>"'`]/.test(s) || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(s) || /^[A-Za-z]:/.test(s)) return null;
  if (s.startsWith("/") || s.startsWith("~")) return null;
  const segs = s.split("/");
  const last = segs.pop();
  if (segs.some((x) => x === "" || x === "." || x === "..") || last === "." || last === "..") return null;
  return s;
}

/** Marker text for a section. `h` is left out when it is not given. */
export const renderMarker = ({ id, anchors, h = null }) => `<!-- map:section id=${id} anchors=${anchors.join(",")}${h ? ` h=${h}` : ""} -->`;

/** The marker's attributes → { id, anchors, h } or { error }. */
function parseMarkerAttrs(attrs) {
  const out = { id: null, anchors: [], h: null };
  const seen = new Set();
  for (const part of attrs.split(/\s+/).filter(Boolean)) {
    const eq = part.indexOf("=");
    if (eq < 1) return { error: `a marker attribute is key=value (got ${JSON.stringify(printable(part.slice(0, 30)))})` };
    const k = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (!["id", "anchors", "h"].includes(k)) return { error: `unknown marker attribute ${JSON.stringify(printable(k.slice(0, 20)))}` };
    if (seen.has(k)) return { error: `the marker names ${k} twice` };
    seen.add(k);
    if (k === "id") out.id = v;
    else if (k === "h") {
      if (!H12.test(v)) return { error: "h is 12 lowercase hex characters" };
      out.h = v;
    } else {
      const list = v.split(",");
      if (list.length > MAX_ANCHORS) return { error: `a section names at most ${MAX_ANCHORS} anchors` };
      for (const a of list) {
        if (cleanPath(a) === null) return { error: `anchor ${JSON.stringify(printable(a.slice(0, 40)))} is not a project-relative path` };
      }
      out.anchors = list;
    }
  }
  if (!out.id) return { error: "the marker has no id" };
  if (!/^[a-z0-9-]{1,24}$/.test(out.id)) return { error: "the section id is lower-case letters, digits and hyphens, at most 24" };
  if (!out.anchors.length) return { error: "the marker has no anchors" };
  return out;
}

/**
 * Parse a map doc.
 * → { preamble, sections: [{ id, anchors, h, line, text, body }], problems: [{ code, line?, section?, msg }] }
 * `line` is the marker's 1-based line; `text` is the marker line plus the body; `body` is the lines after the marker (a string).
 * Parsing never throws; what is wrong is in `problems` (the doc is still split as far as it can be).
 */
export function parseMap(text) {
  const src = String(text ?? "");
  const lines = src.split(/\r\n|\n|\r/);
  const problems = [];
  const sections = [];
  const preamble = [];
  let cur = null;
  const seenIds = new Set();
  // Every HTML comment in the doc: one that is not a whole-line marker is "another comment" (its place is reported by line).
  const lineOfIndex = (idx) => src.slice(0, idx).split(/\r\n|\n|\r/).length;
  const markerLines = new Set();
  lines.forEach((l, i) => {
    if (/^<!--\s*map:section\b/.test(l.trim())) markerLines.add(i + 1);
  });
  for (const m of src.matchAll(ANY_COMMENT)) {
    const ln = lineOfIndex(m.index);
    const whole = lines[ln - 1]?.trim() === m[0].trim() && MARKER.test(m[0].trim());
    if (m[0] === "<!--") problems.push({ code: "comment-other", line: ln, msg: "an HTML comment is never closed" });
    else if (!whole) problems.push({ code: "comment-other", line: ln, msg: markerLines.has(ln) ? "a map marker is on a line of its own, with nothing else on it" : "the map has no HTML comment except its section markers" });
  }
  let fence = false;
  lines.forEach((raw, i) => {
    const ln = i + 1;
    const t = raw.trim();
    if (/^(```|~~~)/.test(t)) fence = !fence;
    const mk = !fence ? MARKER.exec(t) : null;
    if (mk) {
      const a = parseMarkerAttrs(mk[1]);
      if (a.error) {
        problems.push({ code: "marker-bad", line: ln, msg: a.error });
        cur = null; // the lines after a bad marker belong to nothing: they are not counted as a section
        return;
      }
      if (!SECTION_IDS.includes(a.id)) problems.push({ code: "id-unknown", line: ln, msg: `a section id is one of ${SECTION_IDS.join(", ")}` });
      else if (seenIds.has(a.id)) problems.push({ code: "id-duplicate", line: ln, section: safeId(a.id), msg: `section ${safeId(a.id)} has more than one marker` });
      seenIds.add(a.id);
      cur = { id: a.id, anchors: a.anchors, h: a.h, line: ln, textLines: [raw], bodyLines: [] };
      sections.push(cur);
      return;
    }
    if (cur) {
      cur.textLines.push(raw);
      cur.bodyLines.push(raw);
    } else preamble.push(raw);
  });
  return {
    preamble: preamble.join("\n"),
    sections: sections.map((s) => ({ id: s.id, anchors: s.anchors, h: s.h, line: s.line, text: s.textLines.join("\n"), body: s.bodyLines.join("\n") })),
    problems,
  };
}

/** The backticked paths a line names (`src/a.mjs`, `src/a.mjs:12`, `src/hooks/`); each is cleaned of a trailing :line, (), or punctuation. */
export function pathsInLine(line) {
  const out = [];
  for (const m of String(line).matchAll(/`([^`\n]{1,160})`/g)) {
    const raw = m[1].trim().replace(/:\d+(?::\d+)?$/, "").replace(/\(\)$/, "").replace(/[.,;:]+$/, "");
    if (raw.includes("/") || /\.[A-Za-z0-9]{1,8}$/.test(raw)) {
      const c = cleanPath(raw);
      if (c) out.push(c);
    }
  }
  return out;
}

/** Is `p` the anchor, or inside the anchor folder? An anchor `src/hooks/` or `src/hooks` covers `src/hooks/a.mjs`. */
export const coveredBy = (p, anchor) => {
  const a = anchor.replace(/\/+$/, "");
  return p === a || p.startsWith(`${a}/`) || p === anchor;
};

/** The claim lines of a section's body: [{ line (1-based within the doc), text, paths }]. Fenced code is not a claim. */
export function claimLines(section) {
  const out = [];
  let fence = false;
  section.body.split("\n").forEach((raw, i) => {
    const t = raw.trim();
    if (/^(```|~~~)/.test(t)) {
      fence = !fence;
      return;
    }
    if (fence || !BULLET.test(raw)) return;
    out.push({ line: section.line + 1 + i, text: t, paths: pathsInLine(t) });
  });
  return out;
}

/** The first non-empty, non-heading line of a section's body, one line of at most `max` characters (the index's oneLine). */
export function oneLineOf(section, max = 120) {
  for (const raw of section.body.split("\n")) {
    if (/^\s*#/.test(raw)) continue; // a heading names the section, it does not summarise it
    const t = raw.trim().replace(/^(?:[-*+]|\d{1,3}[.)])\s+/, "");
    if (t && !t.startsWith("```") && !t.startsWith("~~~")) return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  }
  return "";
}

/** A sha256 prefix (12 hex) over the sorted `path:blobId` pairs. pairs: [{ path, blob }]. */
export function sectionHash(pairs) {
  const rows = pairs.map((p) => `${p.path}:${p.blob}`).sort();
  return createHash("sha256").update(rows.join("\n")).digest("hex").slice(0, 12);
}

export const docSha = (text) => createHash("sha256").update(String(text), "utf8").digest("hex");
