// `packs map ...` (plugin-packs-2 plan 4.3, 3.6): the project map's command line. Run by packs/cli.mjs (the packs entry point).
//
//   lint [--json]     the map lint on the whole doc (structure, caps, anchors, claim lines): exit 1 when something blocks
//   index             rebuild the index of anchors and their blob ids (derived: always safe to run)
//   check             the state of the map: trust, lint, index. Read-only
//   init              what to type in your coding agent to have a map written (and `adopt` when an architecture doc exists)
//   accept            YOUR step: shows what changed since you last accepted, asks, then seals the version. Refuses from an agent's shell,
//                     without a terminal, or under an agent process (the review token's checks)
//   adopt [--check]   turn an existing docs/architecture.md or ARCHITECTURE.md into a map: shows the markers it would add; without --check it asks,
//                     applies them through wrap-up (the same apply the review command uses) and accepts the result: one step
//
// Only accept and adopt need the user's own terminal: they make the sealed record. The others write at most the derived index.

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { findAdoptable, readMapDoc } from "../map/doc.mjs";
import { MAP_DOC, docSha, parseMap } from "../map/sections.mjs";
import { lintMap } from "../map/lint.mjs";
import { trackedFiles } from "../map/tree.mjs";
import { mapStatus, mapStatusLines } from "../map/status.mjs";
import { mapTrust } from "../map/trust.mjs";
import { rebuildIndex } from "../map/map-index.mjs";
import { planAdopt } from "../map/map-adopt.mjs";
import { mapInvocations } from "../map/names.mjs";
import { command } from "../../product.mjs";

export const MAP_USAGE = [
  "usage: packs map <command>",
  "  lint [--json]      check docs/architecture.md: structure, size caps, anchors, claim lines",
  "  check              the state of the map: accepted or not, lint, index (read-only)",
  "  index              rebuild the index of anchors and their blob ids",
  "  init               how to have a map written",
  "  accept             accept this version of the map (your own terminal: it shows what changed and asks)",
  "  adopt [--check]    turn an existing architecture doc into a map and accept it, in one step (--check only shows what it would do)",
].join("\n");

/** Problems that stop a version being accepted: the shape of the doc. Stale anchors and unanchored lines are shown, not blocking. */
const STRUCTURAL = new Set(["doc-size", "no-sections", "marker-bad", "id-unknown", "id-duplicate", "comment-other", "section-size"]);
const MAX_SHOWN_LINES = 200;

async function askLine(q) {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(q);
  } finally {
    rl.close();
  }
}

const place = (p) => `${p.section ? `[${p.section}] ` : ""}${p.line ? `line ${p.line}: ` : ""}${p.msg}`;

/** The user's own terminal: the review token (no agent shell, a real terminal, no agent above, the dialog code when the terminal is not vouched for). */
async function ownTerminal({ env, gate, err, ask }) {
  const { reviewToken } = await import("../../memory/review-service.mjs");
  const t = await reviewToken({ ask, out: err, env, isTTY: gate.isTTY, ancestry: gate.ancestry, dialog: gate.dialog });
  return t?.token ? { ok: true, token: t.token } : { ok: false, text: t?.refused ?? "this needs your own terminal" };
}

/** A unified diff, at most MAX_SHOWN_LINES lines. */
async function showDiff(oldText, newText, rel, out) {
  const { unifiedDiff } = await import("../../wrapup/diff.mjs");
  const d = unifiedDiff(oldText, newText, { path: rel });
  const lines = d.text.split("\n");
  for (const l of lines.slice(0, MAX_SHOWN_LINES)) out(l);
  if (lines.length > MAX_SHOWN_LINES || d.tooLarge) out(`... (${d.tooLarge ? "a large change" : `${lines.length} lines`}: only the first ${MAX_SHOWN_LINES} are shown)`);
}

export async function mapMain(argv = [], { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env, gate = {}, cwd = process.cwd() } = {}) {
  const [verb, ...rest] = argv;
  if (!verb || ["help", "--help", "-h"].includes(verb)) {
    out(MAP_USAGE);
    return verb ? 0 : 2;
  }
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const extra = rest.filter((a) => !a.startsWith("--"));
  const allowed = { lint: ["--json"], adopt: ["--check"] }[verb] ?? [];
  if (extra.length || [...flags].some((f) => !allowed.includes(f))) {
    err(`packs map ${verb}: unexpected argument\n${MAP_USAGE}`);
    return 2;
  }
  const root = adRoot({ env });
  const ask = gate.ask ?? askLine;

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
    if (s.isMap) out(`${MAP_DOC} is already a project map. \`packs map check\` shows its state.`);
    else if (s.adoptable) out(`${s.adoptable} exists. \`packs map adopt\` turns it into a map in one step (add --check to preview). Or have your agent write a new one: type ${typed} init.`);
    else out(`Type ${typed} init in your coding agent. It writes the map as one proposal for you to review; applying it accepts it.`);
    return 0;
  }

  if (verb === "accept") {
    const doc = readMapDoc(cwd);
    if (!doc.ok) {
      err(`packs map accept: no readable ${MAP_DOC} (${doc.reason})`);
      return 1;
    }
    const parsed = parseMap(doc.text);
    const lint = lintMap(doc.text, { files: trackedFiles(cwd, { remainingMs: 15000 }), claims: "off" });
    const blocking = lint.problems.filter((p) => STRUCTURAL.has(p.code));
    if (blocking.length) {
      for (const p of blocking) err(`packs map accept: ${place(p)}`);
      err("packs map accept: not accepted. Fix the doc first (`packs map lint` says what is wrong).");
      return 1;
    }
    const t = await ownTerminal({ env, gate, err, ask });
    if (!t.ok) {
      err(`packs map accept: nothing changed: ${t.text}`);
      return 2;
    }
    const project = packProjectKey(cwd, { create: true, env });
    if (!project) {
      err("packs map accept: no project key (the project registry is not usable)");
      return 1;
    }
    const trust = mapTrust({ root, project, doc });
    if (trust.state === "accepted") {
      out(`Already accepted: ${doc.rel} (${doc.sha.slice(0, 8)}). Nothing to do.`);
      return 0;
    }
    const warnings = lint.problems.filter((p) => !STRUCTURAL.has(p.code));
    if (trust.record) {
      out(`${doc.rel} changed since you accepted it (${trust.acceptedAt ?? "earlier"}). The change:`);
      await showDiff(trust.record.text, doc.text, doc.rel, out);
    } else {
      out(`You have not accepted a version of ${doc.rel} yet. This is the whole text (${parsed.sections.length} section${parsed.sections.length === 1 ? "" : "s"}, ${doc.text.length} characters):`);
      await showDiff(null, doc.text, doc.rel, out);
    }
    for (const w of warnings) out(`warning: ${place(w)}`);
    out("It is repo text. Accepting means it may be shown to your agent at session start, as data. It grants no permission either way.");
    const answer = String(await ask("Accept this version? [y/N] ")).trim().toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      out("Not accepted. Nothing changed.");
      return 1;
    }
    const { sealAccepted } = await import("../map/seal.mjs");
    const sealed = sealAccepted({ root, project, rel: doc.rel, text: doc.text, token: t.token });
    const idx = rebuildIndex({ cwd, root, project, text: doc.text });
    out(`Accepted ${doc.rel} (${sealed.sha.slice(0, 8)}). ${idx.ok ? "Index rebuilt." : `The index was not rebuilt (${idx.why}): \`packs map index\` does it.`} Session start shows the map line from now on.`);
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
    out(`Adopting ${plan.rel} as the project map: ${plan.sections.length} marker${plan.sections.length === 1 ? "" : "s"} added, no other text changed${plan.kind === "doc-new" ? `. The root file stays; the map is ${MAP_DOC}` : ""}.`);
    for (const s of plan.sections) out(`  ${s.id}: anchors ${s.anchors.join(", ")}`);
    await showDiff(plan.kind === "doc-new" ? null : plan.oldText, plan.newText, MAP_DOC, out);
    if (flags.has("--check")) {
      out("(--check: nothing was changed. Run `packs map adopt` in your own terminal to apply it.)");
      return 0;
    }
    const t = await ownTerminal({ env, gate, err, ask });
    if (!t.ok) {
      err(`packs map adopt: nothing changed: ${t.text}`);
      return 2;
    }
    const answer = String(await ask("Add these markers and accept the result as your project map? [y/N] ")).trim().toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      out("Not adopted. Nothing changed.");
      return 1;
    }
    const r = await applyAdoption({ cwd, env, plan, token: t.token });
    if (!r.ok) {
      err(`packs map adopt: not applied: ${r.why}`);
      return 1;
    }
    out(r.text);
    return 0;
  }

  err(`packs map: unknown command ${JSON.stringify(String(verb).slice(0, 40))}\n${MAP_USAGE}`);
  return 2;
}

/** Store the adoption as a wrap-up proposal (checked like any other: schema, target, the map lint) and apply it with the user's review token. */
async function applyAdoption({ cwd, env, plan, token }) {
  const [{ validateProposal }, { resolveTarget, proposalKey }, { addProposal }, { applyProposal }, { readConfig }] = await Promise.all([
    import("../../wrapup/schema.mjs"),
    import("../../wrapup/submit.mjs"),
    import("../../wrapup/store.mjs"),
    import("../../wrapup/apply.mjs"),
    import("../../wrapup/config.mjs"),
  ]);
  // What the user said yes to is the text they were shown: if the file moved while they decided, nothing is applied.
  const now = readMapDoc(cwd, plan.rel);
  if (!now.ok || now.sha !== docSha(plan.oldText)) return { ok: false, why: `${plan.rel} changed while you were deciding: nothing was applied. Run \`packs map adopt\` again` };
  const v = validateProposal(plan.proposal);
  if (!v.ok) return { ok: false, why: `the proposal did not validate (${v.why})` };
  const resolved = resolveTarget({ cwd, p: v.p, inv: [], env, cfg: readConfig({ env }), notes: new Map() });
  if (!resolved.ok) return { ok: false, why: resolved.why };
  const rec = addProposal(cwd, { ...resolved.p, key: proposalKey(resolved.p), session: null, brief_id: null, host: "map-adopt", flagged: false, flags: [], redactions: { secrets: [], personal: 0 } });
  const r = await applyProposal(cwd, rec.id, { token, env });
  if (!r.ok) return { ok: false, why: r.why ?? "the apply refused" };
  return { ok: true, text: `Done. ${r.text ?? ""}\nUndo it with the wrap-up review command (proposal ${rec.id}); it is kept as an applied proposal. Re-run \`${command("packs map check")}\` to see the state.`.trim() };
}
