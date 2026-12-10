// What `packs status`, doctor and `packs map check` say about the project map (plugin-packs-2 plan 4.3: "the hint appears in `packs status`, doctor
// and `map_get`, not at every start"). Read-only; never throws (a failure is "unreadable").
//
//   mapStatus({ cwd, env, root? }) → { present, isMap, rel, sections, state, trustNote, acceptedAt, index, adoptable, problems }
//     state   absent | never | accepted | changed | unverified | not-a-map   (trust.mjs; "not-a-map" is a doc with no markers)
//     index   missing | fresh | stale | integrity | none (no map)
//   mapStatusLines(s)  the human lines

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { findAdoptable, readMapDoc } from "./doc.mjs";
import { MAP_DOC, parseMap, printable, safeId } from "./sections.mjs";
import { readIndex } from "./map-index.mjs";
import { TRUST_NOTE, mapTrust } from "./trust.mjs";

export function mapStatus({ cwd, env = process.env, root = adRoot({ env }) } = {}) {
  try {
    const doc = readMapDoc(cwd);
    if (!doc.ok) {
      const adoptable = doc.reason === "absent" ? findAdoptable(cwd)?.rel ?? null : null;
      return { present: false, isMap: false, rel: MAP_DOC, sections: [], state: doc.reason === "absent" ? "absent" : "unreadable", reason: doc.reason, trustNote: null, index: "none", adoptable, problems: [] };
    }
    const parsed = parseMap(doc.text);
    if (!parsed.sections.length) return { present: true, isMap: false, rel: doc.rel, sections: [], state: "not-a-map", trustNote: null, index: "none", adoptable: doc.rel, problems: parsed.problems.map((p) => p.msg) };
    const project = packProjectKey(cwd, { create: false, env });
    const trust = mapTrust({ root, project, doc });
    const idx = readIndex(root, project);
    const index = idx.ok ? (idx.record.docSha === doc.sha ? "fresh" : "stale") : idx.reason === "absent" ? "missing" : "integrity";
    return { present: true, isMap: true, rel: doc.rel, sections: parsed.sections.map((s) => safeId(s.id)), state: trust.state, trustNote: TRUST_NOTE[trust.state] ?? null, acceptedAt: trust.acceptedAt ?? null, index, adoptable: null, problems: parsed.problems.map((p) => printable(p.msg)) };
  } catch (e) {
    return { present: false, isMap: false, rel: MAP_DOC, sections: [], state: "unreadable", reason: String(e?.message ?? e).slice(0, 80), trustNote: null, index: "none", adoptable: null, problems: [] };
  }
}

const INDEX_NOTE = { missing: "not built yet (`packs map index` builds it)", fresh: "up to date", stale: "built from an older version (`packs map index` rebuilds it)", integrity: "does not verify (`packs map index` rebuilds it)" };

export function mapStatusLines(s) {
  if (s.state === "unreadable") return [`${s.rel} cannot be used (${s.reason ?? "unreadable"})`];
  if (!s.present) return [s.adoptable ? `no project map yet; ${s.adoptable} exists and \`packs map adopt\` can turn it into one` : "no project map yet (the map command with init writes one)"];
  if (!s.isMap) return [`${s.rel} has no section markers, so it is not a project map; \`packs map adopt\` can make it one`];
  const lines = [`${s.rel}: ${s.sections.length} section${s.sections.length === 1 ? "" : "s"} (${s.sections.join(", ")}); ${s.trustNote}`];
  lines.push(`index: ${INDEX_NOTE[s.index] ?? s.index}`);
  if (s.problems.length) lines.push(`structure: ${s.problems[0]}${s.problems.length > 1 ? ` (+${s.problems.length - 1} more)` : ""} (\`packs map lint\`)`);
  return lines;
}
