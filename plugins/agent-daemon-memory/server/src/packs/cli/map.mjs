// `packs map ...` (plugin-packs-2 plan 4.3, 3.6): the project map's command line. Run by packs/cli.mjs (the packs entry point).
//
//   lint [--json]     the map lint on the whole doc (structure, caps, anchors, claim lines): exit 1 when something blocks
//   index             rebuild the index of anchors and their blob ids (derived: always safe to run)
//   check             the state of the map: trust, lint, index, and which sections are stale (their anchored files changed). Read-only
//   init              what to type in your coding agent to have a map written (and `adopt` when an architecture doc exists)
//   adopt [--check]   turn an existing docs/architecture.md or ARCHITECTURE.md into a map: adds the section markers and rebuilds the index.
//                     --check only prints the text it would write
//   accept            kept from older versions: says there is nothing to accept, and changes nothing
//
// Nothing here asks: an agent may run every verb. The map is an ordinary file of the project (git has its history).

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { findAdoptable, readMapDoc } from "../map/doc.mjs";
import { MAP_DOC, parseMap, printable, safeId } from "../map/sections.mjs";
import { lintMap } from "../map/lint.mjs";
import { trackedFiles } from "../map/tree.mjs";
import { mapStatus, mapStatusLines } from "../map/status.mjs";
import { rebuildIndex } from "../map/map-index.mjs";
import { checkDrift, driftLines } from "../map/drift.mjs";
import { planAdopt } from "../map/map-adopt.mjs";
import { mapInvocations } from "../map/names.mjs";
import { writeFileAtomic } from "../../atomic-write.mjs";

export const MAP_USAGE = [
  "usage: packs map <command>",
  "  lint [--json]      check docs/architecture.md: structure, size caps, anchors, claim lines",
  "  check              the state of the map: lint, index, stale sections (read-only)",
  "  index              rebuild the index of anchors and their blob ids",
  "  init               how to have a map written",
  "  adopt [--check]    turn an existing architecture doc into a map: adds the section markers and asks nothing (--check only shows what it would do; --yes is accepted)",
].join("\n");

const place = (p) => `${p.section ? `[${safeId(p.section)}] ` : ""}${p.line ? `line ${p.line}: ` : ""}${p.msg}`;

export async function mapMain(argv = [], { out: rawOut = (l) => console.log(l), err: rawErr = (l) => console.error(l), env = process.env, cwd = process.cwd() } = {}) {
  // Every line goes through printable() (per line): text derived from a repo (a message that echoes a marker, a path, an error) can carry control,
  // format and bidi characters, C1 ones included, and must not reach a terminal raw.
  const clean = (l) => String(l).split("\n").map(printable).join("\n");
  const out = (l) => rawOut(clean(l));
  const err = (l) => rawErr(clean(l));
  const [verb, ...rest] = argv;
  if (!verb || ["help", "--help", "-h"].includes(verb)) {
    out(MAP_USAGE);
    return verb ? 0 : 2;
  }
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const extra = rest.filter((a) => !a.startsWith("--"));
  const allowed = { lint: ["--json"], adopt: ["--check", "--yes"] }[verb] ?? [];
  if (extra.length || [...flags].some((f) => !allowed.includes(f))) {
    err(`packs map ${verb}: unexpected argument\n${MAP_USAGE}`);
    return 2;
  }
  const root = adRoot({ env });

  if (verb === "lint") {
    const doc = readMapDoc(cwd);
    if (!doc.ok) {
      err(`packs map lint: no readable ${MAP_DOC} (${doc.reason})`);
      return 1;
    }
    const files = trackedFiles(cwd, { remainingMs: 15000 });
    const r = lintMap(doc.text, { files });
    if (flags.has("--json")) out(JSON.stringify({ ok: r.ok, problems: r.problems, notes: r.notes }, null, 2));
    else {
      for (const p of r.problems) out(`problem: ${place(p)}`);
      for (const n of r.notes) out(`note: ${place(n)}`);
      out(r.ok ? `${MAP_DOC}: ok (${parseMap(doc.text).sections.length} sections, ${doc.text.length} characters)` : `${MAP_DOC}: ${r.problems.length} problem${r.problems.length === 1 ? "" : "s"}`);
    }
    return r.ok ? 0 : 1;
  }

  if (verb === "check") {
    const s = mapStatus({ cwd, env, root });
    for (const l of mapStatusLines(s)) out(l);
    if (s.isMap) {
      const doc = readMapDoc(cwd);
      const r = lintMap(doc.text, { files: trackedFiles(cwd, { remainingMs: 15000 }), claims: "off" });
      for (const p of r.problems) out(`  problem: ${place(p)}`);
      out(r.problems.length ? `lint: ${r.problems.length} problem${r.problems.length === 1 ? "" : "s"} (\`packs map lint\` is the strict form)` : "lint: ok");
      for (const l of driftLines(checkDrift({ cwd, env, root, remainingMs: 15000 }))) out(l);
    }
    return 0;
  }

  if (verb === "index") {
    const project = packProjectKey(cwd, { create: true, env });
    const r = rebuildIndex({ cwd, root, project });
    if (!r.ok) {
      err(`packs map index: ${r.why}`);
      return 1;
    }
    out(`index written: ${r.index.sections.length} section${r.index.sections.length === 1 ? "" : "s"}, doc ${r.index.docSha.slice(0, 8)}${r.index.head ? `, head ${r.index.head.slice(0, 8)}` : ""}`);
    return 0;
  }

  if (verb === "init") {
    const typed = mapInvocations();
    const s = mapStatus({ cwd, env, root });
    if (s.state === "unreadable") out(`${MAP_DOC} cannot be used (${printable(s.reason ?? "unreadable")}), so there is nothing to start from: fix that first.`);
    else if (s.isMap) out(`${MAP_DOC} is already a project map. \`packs map check\` shows its state.`);
    else if (s.adoptable) out(`${s.adoptable} exists. \`packs map adopt\` turns it into a map (add --check to preview). Or have your agent write a new one: type ${typed} init.`);
    else out(`Type ${typed} init in your coding agent. It writes the map from the code.`);
    return 0;
  }

  if (verb === "accept") {
    out(`Nothing to accept: ${MAP_DOC} is used as it is. \`packs map check\` shows its state.`);
    return 0;
  }

  if (verb === "adopt") {
    const found = findAdoptable(cwd);
    if (!found) {
      err(`packs map adopt: no ${MAP_DOC} or ARCHITECTURE.md here. Type ${mapInvocations()} init in your coding agent to have a map written.`);
      return 1;
    }
    const files = trackedFiles(cwd, { remainingMs: 15000 });
    const plan = planAdopt({ text: found.text, rel: found.rel, files });
    if (!plan.ok) {
      (plan.already ? out : err)(`packs map adopt: ${plan.why}`);
      return plan.already ? 0 : 1;
    }
    const n = plan.sections.length;
    const what = `${n} marker${n === 1 ? "" : "s"}, no other text changed${plan.rel === MAP_DOC ? "" : `. ${plan.rel} stays; the map is ${MAP_DOC}`}`;
    if (flags.has("--check")) {
      out(`${plan.rel} can be the project map: ${what}. The text it would write:`);
      out(plan.newText);
      out("(--check: nothing was changed.)");
      return 0;
    }
    const why = await writeAdopted(cwd, plan);
    if (why) {
      err(`packs map adopt: nothing changed: ${why}`);
      return 1;
    }
    out(`Adopted ${plan.rel} as the project map: ${what}.`);
    for (const s of plan.sections) out(`  ${safeId(s.id)}: anchors ${s.anchors.join(", ")}`);
    const idx = rebuildIndex({ cwd, root, project: packProjectKey(cwd, { create: true, env }), text: plan.newText });
    out(idx.ok ? "Index built. Session start shows the map line from now on." : `The index was not built (${idx.why}): \`packs map index\` does it.`);
    return 0;
  }

  err(`packs map: unknown command ${JSON.stringify(String(verb).slice(0, 40))}\n${MAP_USAGE}`);
  return 2;
}

/** Write the adopted text to docs/architecture.md, only over the text that was read (never through a link) → "" when written, else why not. */
async function writeAdopted(cwd, plan) {
  const inPlace = plan.rel === MAP_DOC;
  const now = readMapDoc(cwd, plan.rel);
  if (!now.ok || now.text !== plan.oldText) return `${plan.rel} changed meanwhile: run \`packs map adopt\` again`;
  if (!inPlace) {
    const there = readMapDoc(cwd);
    if (there.reason !== "absent") return `${MAP_DOC} cannot be written (${there.reason ?? "it exists"})`;
  }
  const file = path.join(fs.realpathSync.native(cwd), ...MAP_DOC.split("/"));
  try {
    const crlf = fs.readFileSync(path.join(cwd, ...plan.rel.split("/")), "utf8").includes("\r\n");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await writeFileAtomic(file, crlf ? plan.newText.replace(/\n/g, "\r\n") : plan.newText);
    return "";
  } catch (e) {
    return `${MAP_DOC} could not be written (${e?.code ?? "error"})`;
  }
}
