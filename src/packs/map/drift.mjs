// Map drift (plugin-packs-2 plan 4.3, M2): which sections of the project map describe files that have changed since the map's index was
// built. Deterministic, no model: the index (map-index.mjs) holds, per section, the (path, blob id) pairs of the files its anchors covered
// and their hash `h`; the check re-resolves the doc's anchors against the tracked files NOW (one `git ls-files -s`, through safeGit: nothing a
// repository controls can run) and compares. Blob ids, not history, decide, so a squash, a rebase, an amend and a shallow clone are all fine.
//
//   checkDrift({ cwd, env?, root?, project?, deadline?, remainingMs?, skipIfSameHead?, doc?, index?, files?, head? })
//     → { state, why?, head, indexHead, history, indexOlder, sections: [{ id, status, changes, more }] }
//
//   state     fresh | stale | unknown. `unknown` is "this check cannot say" (no map, no verified index, git did not answer, no time): never an error
//   history   how the index's commit relates to HEAD: same | ahead (an ancestor) | rewritten (not an ancestor: a rebase, a squash) | unknown
//             (that commit is not in this repository: a shallow clone, a gc). Asked only when a section is stale, and only to find a partial rename
//   status    fresh (the hash matches: the files are as they were) | stale
//   changes   [{ kind, path, to?, partial? }], at most MAX_CHANGES per section, `more` is how many were left out
//             kind  renamed   the path is gone and the same blob (identical content) sits elsewhere, or git's rename detection (-M, from the
//                             index's commit) pairs it with a file that changed too (partial: true)
//                   deleted   the path is gone and no file has its content
//                   modified  the path is there with another blob
//                   added     a tracked file now under an anchor that was not there (listed only when the index kept every path)
//                   unindexed the section is in the doc but the index has no record of it (added by hand): nothing to compare with yet
//                   changed   the hash differs and no single file explains it (the anchors list changed, or more files than the index kept)
//
// What it does not see: a file edited but not yet staged or committed (its blob is the one in the index). That shows once it is staged or committed.

import { packProjectKey } from "../project-key.mjs";
import { adRoot } from "../../ad-root.mjs";
import { isAncestor, nameStatus } from "../git-facts.mjs";
import { readMapDoc } from "./doc.mjs";
import { readIndex } from "./map-index.mjs";
import { SECTION_IDS, parseMap, printable, sectionHash } from "./sections.mjs";
import { anchorPairs, headSha, trackedFiles } from "./tree.mjs";

export const MAX_CHANGES = 6;
export const DEFAULT_BUDGET_MS = 4000;

const base = (name) => name.slice(name.lastIndexOf("/") + 1);

const unknown = (why, extra = {}) => ({ state: "unknown", why, head: null, indexHead: null, history: "unknown", indexOlder: false, sections: [], ...extra });

/** blob id → the tracked paths that hold it (built once, only when a path is missing). */
function blobIndex(files) {
  const m = new Map();
  for (const [p, b] of files) {
    const l = m.get(b);
    if (l) l.push(p);
    else m.set(b, [p]);
  }
  for (const l of m.values()) l.sort();
  return m;
}

const EMPTY_BLOBS = new Set(["e69de29bb2d1d6434b8b29ae775ad8c2e48c5391", "473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813"]);

/**
 * Where did a missing file's content go? A tracked path with the same blob that the section did not already list. Only when that is certain: an
 * empty file matches nothing (every empty file has one blob), and with several candidates only a single one with the same file name counts.
 * Otherwise the file is "deleted": a wrong "renamed" would send the agent to the wrong path.
 */
function movedTo(path, blob, byBlob, recorded) {
  if (EMPTY_BLOBS.has(blob)) return null;
  const c = (byBlob.get(blob) ?? []).filter((p) => p !== path && !recorded.has(p));
  if (c.length <= 1) return c[0] ?? null;
  const same = c.filter((p) => base(p) === base(path));
  return same.length === 1 ? same[0] : null;
}

/**
 * One section: the index's section against the files now. Pure.
 * @param {{ id: string, anchors: {path: string, blob: string}[], anchorFiles?: number, h: string }} s   the index's section
 * @param {string[]} anchors    the doc's anchors for it (what they cover NOW)
 * @param {Map<string,string>} files   tracked path → blob
 * @param {{ byBlob: () => Map, partial: () => Map }} lazy   lookups that cost something are made only when needed
 */
export function sectionDrift(s, anchors, files, lazy) {
  const cur = anchorPairs(files, anchors);
  if (sectionHash(cur) === s.h) return { id: s.id, status: "fresh", changes: [], more: 0 };
  const recorded = new Map((s.anchors ?? []).map((p) => [p.path, p.blob]));
  const truncated = (Number(s.anchorFiles) || recorded.size) > recorded.size;
  const curMap = new Map(cur.map((p) => [p.path, p.blob]));
  const changes = [];
  const moved = new Set();
  for (const [path, blob] of recorded) {
    const now = files.get(path);
    if (now !== undefined) {
      if (now !== blob) changes.push({ kind: "modified", path });
      continue;
    }
    const to = movedTo(path, blob, lazy.byBlob(), recorded);
    if (to) {
      changes.push({ kind: "renamed", path, to });
      moved.add(to);
      continue;
    }
    const p = lazy.partial().get(path);
    if (p && files.has(p)) {
      changes.push({ kind: "renamed", path, to: p, partial: true });
      moved.add(p);
    } else changes.push({ kind: "deleted", path });
  }
  if (!truncated) for (const path of curMap.keys()) if (!recorded.has(path) && !moved.has(path)) changes.push({ kind: "added", path });
  if (!changes.length) changes.push({ kind: "changed", path: null });
  return { id: s.id, status: "stale", changes: changes.slice(0, MAX_CHANGES), more: Math.max(0, changes.length - MAX_CHANGES) };
}

/** Never throws. See the header. */
export function checkDrift(o = {}) {
  try {
    const env = o.env ?? process.env;
    const cwd = o.cwd;
    const deadline = Number.isFinite(o.deadline) ? o.deadline : Date.now() + (Number.isFinite(o.remainingMs) ? o.remainingMs : DEFAULT_BUDGET_MS);
    const doc = o.doc ?? readMapDoc(cwd);
    if (!doc?.ok) return unknown("no readable map doc");
    const parsed = parseMap(doc.text);
    if (!parsed.sections.length) return unknown("the doc is not a map");
    let index = o.index;
    if (!index) {
      const root = o.root ?? adRoot({ env });
      const project = o.project ?? packProjectKey(cwd, { create: false, env });
      const r = readIndex(root, project);
      if (!r.ok) return unknown(`no verified index (${r.reason})`);
      index = r.record;
    }
    const indexHead = typeof index.head === "string" && /^[0-9a-f]{40,64}$/.test(index.head) ? index.head : null;
    const head = o.head !== undefined ? o.head : headSha(cwd, { deadline });
    if (o.skipIfSameHead && head && head === indexHead) return { state: "fresh", head, indexHead, history: "same", indexOlder: index.docSha !== doc.sha, sections: [] };
    const files = o.files ?? trackedFiles(cwd, { deadline });
    if (!files) return unknown("git did not answer in time", { head, indexHead });

    const indexed = new Map((Array.isArray(index.sections) ? index.sections : []).filter((s) => s && SECTION_IDS.includes(s.id)).map((s) => [s.id, s]));
    let byBlob = null;
    let partial = null;
    let history = null;
    const historyNow = () => {
      if (history) return history;
      if (!head || !indexHead) return (history = "unknown");
      if (head === indexHead) return (history = "same");
      const a = isAncestor(cwd, indexHead, head, { deadline });
      return (history = a === true ? "ahead" : a === false ? "rewritten" : "unknown");
    };
    const lazy = {
      byBlob: () => (byBlob ??= blobIndex(files)),
      // git's own rename detection from the index's commit, for a file that moved AND changed (no identical blob): only when that commit is an ancestor
      partial: () => {
        if (partial) return partial;
        partial = new Map();
        if (historyNow() !== "ahead") return partial;
        for (const r of nameStatus(cwd, { from: indexHead, to: head, deadline }) ?? []) if (r.status === "R" && r.score < 100) partial.set(r.from, r.path);
        return partial;
      },
    };
    const sections = [];
    const seen = new Set();
    for (const s of parsed.sections) {
      if (!SECTION_IDS.includes(s.id) || seen.has(s.id)) continue;
      seen.add(s.id);
      // a section the index has no record of (added by hand since): stale until `packs map index` or an accept records it
      if (!indexed.has(s.id)) {
        sections.push({ id: s.id, status: "stale", changes: [{ kind: "unindexed", path: null }], more: 0 });
        continue;
      }
      sections.push(sectionDrift(indexed.get(s.id), s.anchors, files, lazy));
    }
    const stale = sections.some((s) => s.status === "stale");
    return { state: stale ? "stale" : "fresh", head, indexHead, history: stale ? historyNow() : head && head === indexHead ? "same" : "unknown", indexOlder: index.docSha !== doc.sha, sections };
  } catch (e) {
    return unknown(String(e?.message ?? e).slice(0, 80));
  }
}

/** The ids of the stale sections of a check (fixed ids only), in the doc's order. */
export const staleIds = (r) => (r?.state === "stale" ? r.sections.filter((s) => s.status === "stale").map((s) => s.id) : []);

const changeLine = (c) => {
  if (c.kind === "changed") return "the set of files its anchors cover changed";
  if (c.kind === "unindexed") return "new since the map was last recorded";
  const p = printable(String(c.path).slice(0, 120));
  return c.kind === "renamed" ? `renamed ${p} -> ${printable(String(c.to).slice(0, 120))}${c.partial ? " (and edited)" : ""}` : `${c.kind} ${p}`;
};

/** The human lines of a check for `packs map check` (paths are repository text: shown with control characters escaped). */
export function driftLines(r) {
  if (r.state === "unknown") return [`drift: not checked (${printable(String(r.why ?? "").slice(0, 120))})`];
  const stale = r.sections.filter((s) => s.status === "stale");
  if (!stale.length) return [`drift: none (${r.sections.length} section${r.sections.length === 1 ? "" : "s"} match the files they cover)`];
  const out = [`drift: ${stale.length} of ${r.sections.length} section${r.sections.length === 1 ? "" : "s"} may be stale (history ${r.history}); have your agent patch them with the map command, or \`packs map index\` once the doc is right`];
  for (const s of stale) out.push(`  ${s.id}: ${s.changes.map(changeLine).join("; ")}${s.more ? `; and ${s.more} more` : ""}`);
  return out;
}
