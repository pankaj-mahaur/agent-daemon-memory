// The held, assign and consolidate verbs of this package's CLI (`<bin> held|assign|consolidate`,
// the same as `ad memory held|assign|consolidate`; V4 of the memory split).
//   held [accept|release|drop <id>] [--all-projects] [--json]
//   assign <table>:<id> --project <folder>  ·  assign --list
//   consolidate [--all-projects] [--dry-run] [--apply-merges] [--apply-stale]
// Accepting, releasing, dropping, assigning and applying need your own terminal
// (security/agent-shell.mjs, memory/review-service.mjs).

import path from "node:path";
import { PRODUCT } from "../product.mjs";
import { defaultCommandName } from "./command-name.mjs";
import { workDir } from "../env/workdir.mjs";

export const VERBS = Object.freeze(["held", "assign", "consolidate"]);

const BOOLS = { held: ["--all-projects", "--json", "--yes"], assign: ["--list", "--yes"], consolidate: ["--all-projects", "--dry-run", "--apply-merges", "--apply-stale", "--yes"] };

/** → { flags, positionals } or { error } */
export function parseVerbArgs(verb, argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (verb === "assign" && a === "--project") {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) return { error: "--project needs a folder" };
      flags.project = argv[++i];
    } else if (verb === "assign" && a.startsWith("--project=")) flags.project = a.slice("--project=".length);
    else if (BOOLS[verb].includes(a)) flags[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = true;
    else if (a.startsWith("--")) return { error: `unknown option ${a}` };
    else positionals.push(a);
  }
  return { flags, positionals };
}

const USAGES = {
  held: (c) => `Usage: ${c} held [accept|release|drop <id>] [--all-projects] [--json]`,
  assign: (c) => `Usage: ${c} assign <table>:<id> --project <folder>  ·  ${c} assign --list`,
  consolidate: (c) => `Usage: ${c} consolidate [--all-projects] [--dry-run] [--apply-merges] [--apply-stale]`,
};

/**
 * @param {"held"|"assign"|"consolidate"} verb
 * @param {string[]} argv
 * @param {{ out?: (l: string) => void, env?: object, isTTY?: () => boolean, ask?: (q: string) => Promise<string>,
 *           cwd?: string, command?: string, rulesCmd?: string|null }} [deps]  command: how the user types these verbs
 *           ("ad memory" from ad); rulesCmd: the base the rules notices name (as the rules verbs get it)
 * @returns {Promise<number>} exit code
 */
export async function memoryVerbMain(verb, argv, { out = (l) => console.log(l), env = process.env, isTTY, ask, cwd = workDir(), command = defaultCommandName(), rulesCmd = null } = {}) {
  if (argv.includes("--help") || argv.includes("-h")) {
    out(USAGES[verb](command));
    return 0;
  }
  const parsed = parseVerbArgs(verb, argv);
  if (parsed.error) {
    out(`${parsed.error}\n${USAGES[verb](command)}`);
    return 1;
  }
  const { flags, positionals } = parsed;
  const ep = await import("./episodic.mjs");
  const io = { ask: ask ?? (async () => "") };

  if (verb === "held") {
    const handle = await ep.db();
    if (!handle) {
      out(`${PRODUCT.package}: better-sqlite3 not installed — no episodic store`);
      return 1;
    }
    const { hookProjectKeys } = await import("./scope.mjs");
    const { memoryHeld } = await import("./held.mjs");
    const keys = flags.allProjects ? null : await hookProjectKeys(cwd, { env });
    const [action, ref] = positionals;
    return memoryHeld(action, { ref, yes: flags.yes === true, keys, handle, json: flags.json || false, env, ...(isTTY ? { isTTY } : {}), io, out, command, rulesCmd });
  }

  if (verb === "assign") {
    const handle = await ep.db();
    if (!handle) {
      out(`${PRODUCT.package}: better-sqlite3 not installed — no episodic store`);
      return 1;
    }
    const { memoryAssign } = await import("./assign.mjs");
    return memoryAssign({ yes: flags.yes === true, ref: positionals[0], project: flags.project, list: flags.list || false, handle, io, out, env, ...(isTTY ? { isTTY } : {}), command });
  }

  // consolidate
  const con = await import("./consolidate.mjs");
  const slug = flags.allProjects ? null : ep.projectSlug(path.resolve(cwd));
  const analysis = await con.analyzeConsolidation({ projectSlug: slug });
  if (!analysis.driver) {
    out(`${PRODUCT.package}: better-sqlite3 not installed — consolidation unavailable`);
    return 1;
  }
  out(`Scanned ${analysis.scanned} active learning(s)${slug ? ` for ${slug}` : ""}:`);
  out(`  merge clusters:   ${analysis.mergeClusters.length}`);
  out(`  stale candidates: ${analysis.staleCandidates.length}`);
  out(`  contradictions:   ${analysis.contradictions.length}`);

  if (flags.applyMerges || flags.applyStale) {
    // Explicit apply: the user reviewed the proposal, so the ids it names are what's applied —
    // never a fresh analysis. No proposal: nothing to apply. Retiring accepted notes needs the
    // review token, in the user's own terminal (review-service.mjs).
    const merges = flags.applyMerges ? await con.readReviewedProposal(cwd, "merges") : null;
    const stale = flags.applyStale ? await con.readReviewedProposal(cwd, "stale") : null;
    if ((flags.applyMerges && !merges) || (flags.applyStale && !stale)) {
      out(`${command} consolidate: no reviewed ${flags.applyMerges && !merges ? "merge" : "stale"} proposal to apply. Run ${command} consolidate first, review the file it writes, then apply.`);
      return 1;
    }
    const { reviewToken } = await import("./review-service.mjs");
    const gate = await reviewToken({ env, ...(isTTY ? { isTTY } : {}) });
    if (gate.refused) {
      out(`${command} consolidate: ${gate.refused}`);
      return 2;
    }
    if (merges) out(`  ✓ superseded ${await con.applyReviewedMerges(merges.merges, gate.token)} duplicate(s) from ${path.basename(merges.path)}`);
    if (stale) out(`  ✓ archived ${await con.applyReviewedStale(stale.stale, gate.token)} stale learning(s) from ${path.basename(stale.path)}`);
    // A merge moves its rules to the learning that replaced it; the snapshot follows.
    try {
      const handle = await ep.db();
      const r = handle ? await (await import("./rules-finish.mjs")).afterReview(handle, gate.token, { cmd: rulesCmd }) : null;
      if (r?.switch?.why) out(`  ${r.switch.why}`);
      for (const l of r?.switch?.codex ?? []) out(`  ${l.trim()}`);
    } catch (e) {
      out(`  the rules file wasn't rebuilt (${e?.message ?? e}); it keeps the rules it had until the next review`);
    }
    return 0;
  }

  if (analysis.mergeClusters.length + analysis.staleCandidates.length + analysis.contradictions.length === 0) {
    out("\nNothing to consolidate — memory is clean.");
    return 0;
  }
  const paths = await con.writeConsolidationProposals(analysis, { cwd, dryRun: flags.dryRun, command });
  for (const p of paths) out(`  ${flags.dryRun ? "(dry-run) would write" : "→"} ${p}`);
  out(`\nReview the proposal(s), then apply with ${command} consolidate --apply-merges / --apply-stale, or delete to reject.`);
  return 0;
}
