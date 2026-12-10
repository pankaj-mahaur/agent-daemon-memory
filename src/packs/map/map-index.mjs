// The map's index (plugin-packs-2 plan 4.3): derived from the doc and the tracked files, so it can always be rebuilt. A lost or forged
// index costs a rebuild and nothing else. It is a record in the packs' own store, sealed by the agent signer ("recorded", not "approved").
//
//   <ad root>/memory/map/<projectKey>/index.json
//   { docSha, head, builtAt, sections: [{ id, oneLine, anchors: [{ path, blob }], anchorFiles, h }] }
//
//   h            sectionHash over every file an anchor covers (the true value; the doc's marker may carry it too)
//   anchors      at most INDEX_PAIRS_MAX (path, blob) pairs of the files a section covers, for the drift check that comes with the next part;
//                anchorFiles is how many there are in all
//
//   buildIndex({ text, files, head, now })    pure: the record from the doc text and the tracked files
//   writeIndex(root, project, index)          the store's writer (atomic, link-safe, sealed)
//   readIndex(root, project)                  → { ok: true, record } | { ok: false, reason }
//   rebuildIndex({ cwd, root, project, text?, files?, head? })   read what is missing from the project and write it → { ok, index?, why? }

import { readRecordChecked, writeRecord } from "../store.mjs";
import { docSha, oneLineOf, parseMap, sectionHash, SECTION_IDS } from "./sections.mjs";
import { anchorPairs, headSha, trackedFiles } from "./tree.mjs";
import { readMapDoc } from "./doc.mjs";

export const INDEX_NAME = "index";
export const INDEX_PAIRS_MAX = 200;

export function buildIndex({ text, files, head = null, now = new Date() }) {
  const doc = parseMap(text);
  const sections = [];
  for (const s of doc.sections) {
    if (!SECTION_IDS.includes(s.id)) continue;
    const pairs = anchorPairs(files, s.anchors);
    sections.push({ id: s.id, oneLine: oneLineOf(s), anchors: pairs.slice(0, INDEX_PAIRS_MAX), anchorFiles: pairs.length, h: sectionHash(pairs) });
  }
  return { docSha: docSha(String(text).replace(/\r\n?/g, "\n")), head, builtAt: now.toISOString(), sections };
}

export const writeIndex = (root, project, index) => writeRecord(root, "map", project, INDEX_NAME, index);

export const readIndex = (root, project) => (project ? readRecordChecked(root, "map", project, INDEX_NAME) : { ok: false, reason: "absent" });

/** Build and store the index of the project's map doc. Never throws: a refusal is { ok: false, why }. */
export function rebuildIndex({ cwd, root, project, text, files, head, deadline } = {}) {
  try {
    if (!project) return { ok: false, why: "no project key (the project registry is not usable)" };
    let t = text;
    if (t === undefined) {
      const d = readMapDoc(cwd);
      if (!d.ok) return { ok: false, why: `no readable docs/architecture.md (${d.reason})` };
      t = d.text;
    }
    const f = files ?? trackedFiles(cwd, { deadline, remainingMs: 8000 });
    if (!f) return { ok: false, why: "git did not answer, so the anchors could not be hashed" };
    const index = buildIndex({ text: t, files: f, head: head === undefined ? headSha(cwd, { deadline, remainingMs: 4000 }) : head });
    writeIndex(root, project, index);
    return { ok: true, index };
  } catch (e) {
    return { ok: false, why: String(e?.message ?? e).slice(0, 160) };
  }
}
