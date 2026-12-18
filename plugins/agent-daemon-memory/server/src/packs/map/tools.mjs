// The map pack's tool handler (plugin-packs-2 plan 3.6, 4.3). Agent-side: the MCP server runs it. Read-only.
//
//   mapGetTool(args, ctx)   ctx = { cwd, env, root? }  → text; a refusal is text too (the tool answers, it does not throw)
//
// The answer is always the same shape: one line the plugin writes (what the map is and whether the user accepted this version), then the
// repository's text inside the untrusted wrapper (untrusted.mjs: the fixed header, origin "repo", every line screened, instruction-shaped lines
// withheld). The doc is served in every trust state, because the agent may need it; only the label changes. Nothing is cut out of the header.

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { packSetting } from "../settings.mjs";
import { wrapUntrusted } from "../untrusted.mjs";
import { findAdoptable, readMapDoc } from "./doc.mjs";
import { mapInvocations } from "./names.mjs";
import { SECTION_IDS, parseMap, oneLineOf, MAP_DOC } from "./sections.mjs";
import { TRUST_NOTE, mapTrust } from "./trust.mjs";
import { readIndex } from "./map-index.mjs";

const OFF = "the map pack is off (packs.enabled=off); nothing was read.";
const field = (id) => id.replace(/-/g, "_");
const REASON = { link: "it is a link, which is never followed", "not-a-file": "it is not a plain file", oversize: "it is far over the size cap", outside: "it resolves outside the project", unreadable: "it could not be read" };

export async function mapGetTool(args = {}, ctx = {}) {
  const env = ctx.env ?? process.env;
  if (packSetting("packs.enabled", { env }) === "off") return `map_get: ${OFF}`;
  const cwd = ctx.cwd;
  if (!cwd) return "map_get: no project folder is bound to this server, so there is no map to read.";
  const typed = mapInvocations();
  const doc = readMapDoc(cwd);
  if (!doc.ok) {
    if (doc.reason === "absent") {
      const a = findAdoptable(cwd);
      return a
        ? `No project map yet, but ${a.rel} exists: the user can turn it into one with the map command's adopt verb (${typed}; it adds the section markers, and nothing is changed until they approve it). Nothing to show.`
        : `No project map in this project (${MAP_DOC}). The user can have one written with the map command's init verb (${typed}). Nothing to show.`;
    }
    return `map_get: ${MAP_DOC} cannot be used (${REASON[doc.reason] ?? doc.reason}).`;
  }
  const parsed = parseMap(doc.text);
  if (!parsed.sections.length) {
    return `${MAP_DOC} exists but has no section markers, so it is not a project map yet. The user can turn it into one with the map command's adopt verb (${typed}; nothing changes until they approve it). Nothing to show.`;
  }
  const root = ctx.root ?? adRoot({ env });
  const project = packProjectKey(cwd, { create: false, env });
  const trust = mapTrust({ root, project, doc });
  const head = `Project map (${MAP_DOC}): ${TRUST_NOTE[trust.state] ?? trust.state}.`;
  // Until the user accepts this version, the agent gets the one-line summaries and nothing more (the repo's own text is not served in full).
  const accepted = trust.state === "accepted";
  const view = !accepted && args.view === "section" ? "status" : args.view ?? "status";
  const withheld = !accepted && args.view === "section" ? "The section text is not served until the user accepts this version; here are the one-line summaries.\n" : "";
  const sections = parsed.sections.filter((s) => SECTION_IDS.includes(s.id));

  if (view === "section") {
    const s = sections.find((x) => x.id === args.section);
    if (!args.section) return `map_get: view section needs a section (${SECTION_IDS.join(", ")}).`;
    if (!s) return `map_get: this map has no section ${String(args.section).slice(0, 30)} (it has ${sections.map((x) => x.id).join(", ") || "none"}).`;
    const block = wrapUntrusted("map", { [field(s.id)]: s.body.trim(), anchors: s.anchors }, { maxChars: 2900, perField: 2600, facts: ["anchors"] });
    return `${head}\n${block}`;
  }

  if (view === "index") {
    const r = readIndex(root, project);
    if (!r.ok) return `${head}\nNo index recorded (${r.reason}): \`packs map index\` rebuilds it. Nothing else to show for this view.`;
    const idx = r.record;
    const fields = { doc_sha: String(idx.docSha ?? "").slice(0, 12), head: String(idx.head ?? "").slice(0, 12), built: String(idx.builtAt ?? "") };
    for (const s of Array.isArray(idx.sections) ? idx.sections : []) if (SECTION_IDS.includes(s?.id)) fields[field(s.id)] = `h ${String(s.h ?? "").slice(0, 12)}, ${Number(s.anchorFiles) || 0} files`;
    const stale = idx.docSha !== doc.sha ? "The index was built from an older version of the doc: `packs map index` rebuilds it." : "";
    return [head, wrapUntrusted("map", fields, { maxChars: 1800, facts: Object.keys(fields) }), stale].filter(Boolean).join("\n");
  }

  const fields = {};
  for (const s of sections) {
    fields[field(s.id)] = oneLineOf(s);
    fields[`${field(s.id)}_anchors`] = s.anchors;
  }
  const facts = sections.map((s) => `${field(s.id)}_anchors`);
  return `${head}\n${withheld}${wrapUntrusted("map", fields, { maxChars: 2200, perField: 200, facts })}\n${accepted ? "Ask for one section in full with view section." : "The full sections are served once the user accepts this version."}`;
}
