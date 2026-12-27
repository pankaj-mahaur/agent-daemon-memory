#!/usr/bin/env node
// Moves the items of the content packs under flows/packs into catalog/items/. One-off, kept until
// the packs retire (a finding is fixed in the pack source and this is run again).
//
//   node scripts/catalog-migrate-v1.mjs --lineage <file> [--catalog <dir>]
//
// <file> is the private id-to-lineage map, { "schema": 1, "items": { "<id>": ["<8 hex>"] } }. Only the
// opaque ids of the migrated items reach the tree; the map itself is never committed.
//
// item.md is the pack item's front matter and the body renderPack emits, so the presets carry their
// work-mode section as plain text and the catalog needs nothing from src/flows. The waiver file gets
// a row for each rule the shipped text fails and may be excused from; anything else is printed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { checkCatalog, LEGACY_36, WAIVABLE, WAIVABLE_PAIR } from "../src/catalog/build/lint.mjs";
import { PARAMS } from "../src/catalog/build/schema.mjs";
import { loadPack, renderPack, PACKS_DIR } from "../src/flows/packs.mjs";
import { scanText } from "./check-flows-personal.mjs";
import { flowsHits } from "./release-flows-check.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOVED_ON = "2026-12-22";
const FIRST_SHIPPED = "3.5.1";

const not = (text, use = null) => ({ text, use });
/**
 * What the pack files do not say: where an item sits, its search text and its target tier.
 * `at` is [category, sub]; `also`, `form`, `needs` and `siblings` are optional; `tier` is the one the
 * delta pass aims at.
 */
const PLACE = {
  "adopt-repo": {
    at: ["discover", "orient"], tier: "curated", phase: ["define"],
    summary: "Evaluate an outside repository and take only what fits. Use when handed a repo, plugin or pack.",
    useWhen: ["you are given an outside repository, plugin or skill pack and asked what can be used", "a third-party collection should be brought into your own setup"],
    notFor: [not("a plain dependency install"), not("a study of competing products", "competitor-teardown")],
  },
  "audit-sweep": {
    at: ["review", "audits"], tier: "core", phase: ["review", "build"],
    summary: "Close a findings list chunk by chunk with a progress file. Use when you have findings to fix.",
    useWhen: ["an audit, review, lint run or dependency backlog left a list of findings to close"],
    notFor: [not("finding the problems in the first place", "final-review"), not("one advisory that needs an affected-or-not answer", "security-advisory-triage")],
  },
  "backlog-grooming": {
    at: ["discover", "backlog"], tier: "core", phase: ["plan"],
    summary: "Add future work as rows and reconcile with what shipped. Use when listing work, not building it.",
    useWhen: ["you are listing or sorting future work and not building it", "the list has to be reconciled with what shipped"],
    notFor: [not("building or planning one of the items now")],
  },
  "bake-off": {
    at: ["agent-craft", "evals"], also: ["discover"], tier: "core", phase: ["verify"],
    summary: "Compare variants on real data and lock the winner. Use when only the output can settle a choice.",
    useWhen: ["the right choice can only be seen in real output, such as a model, voice, prompt or setting"],
    notFor: [not("a choice that documents can settle", "research"), not("proving that one unknown works at all", "spike")],
  },
  bearings: {
    at: ["record", "sessions"], tier: "core", phase: ["define"], needs: ["git"],
    summary: "Recap where the work stands and name the next step. Use when a session starts or resumes.",
    useWhen: ["a session starts or resumes after a gap", "you want a where-are-we table in the middle of a session"],
    notFor: [not("a counted progress report", "progress-check"), not("closing the work", "wrap-up")],
  },
  "commit-ship": {
    at: ["ship", "release"], tier: "core", phase: ["ship"], needs: ["git", "shell"],
    summary: "Commit, then push and deploy on a yes per action. Use when finished work must go live. Not for a release with a pre-flight, use ship-it.",
    siblings: [{ id: "ship-it", note: "use when the release needs a pre-flight and a live check of the new build" }],
    useWhen: ["finished work must be committed cleanly and then pushed or deployed"],
    notFor: [not("a release that needs a pre-flight and a live check of the new build", "ship-it"), not("a commit or branch question on its own", "git-etiquette")],
  },
  "competitor-teardown": {
    at: ["discover", "research"], tier: "core", phase: ["define"], needs: ["web"],
    summary: "Study reference products before building the same thing. Use when others already ship it.",
    useWhen: ["you are about to build something that other products already ship"],
    notFor: [not("a question about your own code", "recon"), not("evaluating a repository to adopt", "adopt-repo"), not("picking a tool or checking a claim from sources", "research")],
  },
  "docs-update": {
    at: ["record", "docs"], also: ["ship"], tier: "core", phase: ["communicate"], form: ["checklist"], needs: ["shell", "git"],
    summary: "Fix every doc that a change made stale, in place. Use when a change is verified.",
    useWhen: ["a change is done and verified and the project's documents may be behind it"],
    notFor: [not("a full audit of every document"), not("closing a whole session", "wrap-up")],
  },
  "figma-page": {
    at: ["frontend", "design-to-code"], tier: "core", phase: ["build", "verify"], needs: ["browser"],
    summary: "Build a page to match design frames, section by section. Use when a design must be matched.",
    useWhen: ["design frames or links are handed over and the page has to match them"],
    notFor: [not("open design direction with no frames to match", "ui-build")],
  },
  "final-review": {
    at: ["review", "sign-off"], also: ["ship"], tier: "core", phase: ["review"], needs: ["git", "shell"],
    summary: "Senior sign-off on a task's diff with one verdict. Use when work is ready to commit or merge.",
    useWhen: ["a diff is about to be committed, merged or deployed"],
    notFor: [not("closing a findings list that already exists", "audit-sweep")],
  },
  "git-accident-recovery": {
    at: ["ship", "git-and-worktrees"], tier: "core", phase: ["operate"], needs: ["git", "shell"],
    summary: "Undo a git mistake from a rescue point, mildest way first. Use when git went wrong.",
    useWhen: ["a wrong commit, branch, merge or push has to be undone", "a secret was committed"],
    notFor: [not("ordinary committing and pushing", "git-etiquette")],
  },
  "git-etiquette": {
    at: ["ship", "git-and-worktrees"], tier: "core", phase: ["ship"], needs: ["git"],
    summary: "The good path for commits, branches and pushes. Use when committing, branching or pushing.",
    useWhen: ["you commit, branch or push in a repository"],
    notFor: [not("undoing a mistake", "git-accident-recovery"), not("worktree housekeeping", "worktree-lifecycle")],
  },
  incident: {
    at: ["debug", "triage"], tier: "curated", phase: ["operate"], needs: ["shell"],
    summary: "Stabilise production, keep evidence, then fix the cause. Use when users are affected now.",
    useWhen: ["production is broken for users now"],
    notFor: [not("a planned change on a live server", "server-change"), not("deciding whether an announced flaw affects you", "security-advisory-triage")],
  },
  "layman-debrief": {
    at: ["writing", "messages-and-status"], tier: "core", phase: ["communicate"],
    summary: "Four plain lines about the work just done. Use when you want it explained simply.",
    useWhen: ["you want the simple version of work just done"],
    notFor: [not("a message to someone else", "stakeholder-message"), not("where the whole task stands and what is left", "progress-check"), not("explaining how a protocol or a tool works, from sources", "research")],
  },
  "long-run-continuity": {
    at: ["record", "sessions"], also: ["agent-craft"], tier: "core", phase: ["operate"], form: ["loop"], needs: ["git"],
    summary: "Keep a state file so a long run resumes exactly. Use when work spans days or a limit pause.",
    useWhen: ["work spans days, a compaction, a usage-limit pause or a hand-over"],
    notFor: [not("closing finished work", "wrap-up")],
  },
  "nudge-loop": {
    at: ["agent-craft", "loops"], also: ["frontend"], tier: "core", phase: ["build"], form: ["loop"], needs: ["browser"],
    summary: "Fix one screenshot note at a time and check it. Use when you steer visual work by rounds.",
    useWhen: ["visual work is steered by a screenshot and one line, round after round"],
    notFor: [not("a first build of a page or component", "ui-build")],
  },
  "preview-share": {
    at: ["ship", "deploy"], tier: "core", phase: ["ship", "verify"], needs: ["shell", "browser"],
    summary: "Run a build and prepare a link that really opens. Use when work must be seen running.",
    useWhen: ["work must be seen running by you or someone else"],
    notFor: [not("a deploy to production", "ship-it")],
  },
  "progress-check": {
    at: ["writing", "messages-and-status"], also: ["record"], tier: "core", phase: ["communicate"],
    summary: "A short factual progress report from the files. Use when you ask where things stand.",
    useWhen: ["you ask where things stand, what is left or whether it is done"],
    notFor: [not("explaining in simple words what was just done", "layman-debrief")],
  },
  recon: {
    at: ["discover", "research"], also: ["record"], tier: "core", phase: ["define"],
    summary: "Find where a change goes and what to reuse. Use when about to change code you have not read.",
    useWhen: ["you are about to change code you have not just read", "you need a map of one area before proposing"],
    notFor: [not("a question that needs outside sources", "research")],
  },
  refactor: {
    at: ["build", "refactor-and-migrate"], tier: "curated", phase: ["build"],
    summary: "Change structure without changing behaviour, in green steps. Use when code needs reshaping.",
    useWhen: ["a codebase's structure has to change while its behaviour stays the same"],
    notFor: [not("a behaviour change: build it as its own feature or fix"), not("cleaning up leftovers and caches", "tidy")],
  },
  research: {
    at: ["discover", "research"], tier: "core", phase: ["define"], needs: ["web"],
    summary: "Verify facts from real sources and recommend one option. Use when a question needs sources.",
    useWhen: ["a choice of tool, vendor or approach needs real sources", "a claim has to be checked"],
    notFor: [not("a question about this codebase only", "recon"), not("studying rival products before building the same thing", "competitor-teardown"), not("a choice that only real output can settle", "bake-off"), not("something only running code can prove", "spike")],
  },
  "safe-scripted-edits": {
    at: ["build", "implementation"], tier: "curated", phase: ["build"], needs: ["shell", "git"],
    summary: "Change files by script without losing work. Use when about to bulk replace or restore files.",
    useWhen: ["files are about to be changed by a script, such as a bulk replace or a codemod", "a file is about to be restored from git or a merge conflict resolved"],
    notFor: [not("editing one file by hand in the editor")],
  },
  "security-advisory-triage": {
    at: ["security", "appsec"], tier: "core", phase: ["operate"],
    summary: "Check whether a reported vulnerability affects you. Use when a CVE or security alert arrives.",
    useWhen: ["an advisory, CVE, dependency alert or breach report arrives"],
    notFor: [not("reviewing your own auth or form code", "web-app-security-patterns"), not("working through a long list of review or lint findings", "audit-sweep"), not("production already broken for users right now", "incident")],
  },
  "server-change": {
    at: ["ship", "servers-and-infra"], tier: "core", phase: ["operate"], needs: ["shell"],
    summary: "Plan one deliberate change on a live server and verify it. Use when changing a live server.",
    useWhen: ["a live server has to be changed on purpose"],
    notFor: [not("production already broken for users", "incident"), not("the safe way to run single commands on a server", "server-ops-safety")],
  },
  "server-ops-safety": {
    at: ["ship", "servers-and-infra"], tier: "core", phase: ["operate"], needs: ["shell"],
    summary: "Failure modes of hands-on server work and the safe way. Use when about to touch a live server.",
    useWhen: ["hands-on work on a Linux server: process managers, web server, env files, permissions, limits"],
    notFor: [not("a planned change that needs an audit, a backup and a runbook", "server-change")],
  },
  "session-docs-sync": {
    at: ["record", "docs"], tier: "curated", phase: ["communicate"], needs: ["git"],
    summary: "Route a session's outcomes and lessons into the docs. Use when a multi-step session ends.",
    useWhen: ["a multi-step session ends and its outcomes and lessons belong in documents"],
    notFor: [not("one verified change that made documents stale", "docs-update")],
  },
  "ship-it": {
    at: ["ship", "release"], tier: "core", phase: ["ship"], needs: ["git", "shell"],
    summary: "Take finished work live with a yes per action and proof. Use when work must reach production. Not for a plain commit and push, use commit-ship.",
    siblings: [{ id: "commit-ship", note: "use for a commit and push with no release steps" }],
    useWhen: ["finished work must go to a branch, a pull request or production"],
    notFor: [not("a commit and push with no release steps", "commit-ship")],
  },
  "spend-guard": {
    at: ["ship", "incident-and-watch"], tier: "core", phase: ["operate"],
    summary: "Estimate, get a yes, start small and stop the meter. Use when anything is billed per run.",
    useWhen: ["something is billed per run or per hour: rented machines, paid APIs, rendering, agent budgets"],
    notFor: [not("work that costs nothing per run")],
  },
  spike: {
    at: ["build", "refactor-and-migrate"], tier: "curated", phase: ["define", "build"], needs: ["shell"],
    summary: "Prove one unknown with throwaway code. Use when a plan depends on something not yet seen.",
    useWhen: ["a plan depends on one thing that has not been seen working"],
    notFor: [not("a question the documents answer", "research"), not("comparing several working variants", "bake-off")],
  },
  "stakeholder-message": {
    at: ["writing", "messages-and-status"], tier: "core", phase: ["communicate"],
    summary: "A short plain message for someone else, ready to paste. Use when you need text to send.",
    useWhen: ["you need text for a client, a lead or a colleague and will send it yourself"],
    notFor: [not("a simple explanation for yourself of what was just done", "layman-debrief")],
  },
  tidy: {
    at: ["build", "refactor-and-migrate"], tier: "curated", phase: ["operate"], needs: ["shell", "git", "worktrees"],
    summary: "Audit leftovers and delete only what you approve. Use when a machine or repo needs cleaning.",
    useWhen: ["a machine, workspace or repository has worktrees, branches, caches or leftovers to clear"],
    notFor: [not("changing code structure", "refactor")],
  },
  "ui-build": {
    at: ["frontend", "ui-engineering"], tier: "core", phase: ["build", "verify"], needs: ["browser"],
    field: ["software", "web", "design"],
    summary: "Build a page to a chosen design direction and check it in a browser. Use when looks count.",
    useWhen: ["the main deliverable is something people look at, such as a page, a component or a redesign"],
    notFor: [not("design frames to match section by section", "figma-page"), not("one-line fixes from screenshots", "nudge-loop")],
  },
  "web-app-security-patterns": {
    at: ["security", "appsec"], tier: "core", phase: ["build", "review"],
    summary: "Web app mistakes that pass review, and the safe pattern. Use when building auth or forms.",
    useWhen: ["auth, sessions, public forms, rate limits, admin actions, callbacks or paid API calls are built or reviewed"],
    notFor: [not("deciding whether an advisory affects you", "security-advisory-triage")],
  },
  "windows-safe-commands": {
    at: ["workspace", "shell-and-os"], tier: "core", phase: ["build"], needs: ["shell"],
    summary: "Commands that run on Windows as written, and Git Bash traps. Use when working on Windows.",
    useWhen: ["a command is handed to a Windows user or run on a Windows machine", "a PowerShell error follows a bash-style command"],
    notFor: [not("commands for Linux servers", "server-ops-safety")],
  },
  "worktree-lifecycle": {
    at: ["ship", "git-and-worktrees"], tier: "core", phase: ["build"], needs: ["git", "shell", "worktrees"],
    summary: "Create, update and safely remove git worktrees. Use when doing worktree housekeeping.",
    useWhen: ["a worktree has to be created, brought up to date, audited or removed"],
    notFor: [not("commit and push habits", "git-etiquette"), not("undoing a git mistake", "git-accident-recovery")],
  },
  "wrap-up": {
    at: ["record", "sessions"], also: ["learn"], tier: "core", phase: ["learn"], needs: ["git"],
    summary: "Close work: docs to what shipped, lessons, recap, handoff. Use when work is ending.",
    useWhen: ["a task or a day's work is ending"],
    notFor: [not("bringing documents up to one change only", "docs-update"), not("a recap at the start of a session", "bearings")],
  },
};

/** Every item of every pack folder, wired or not, with the SKILL.md renderPack gives it. */
export function packItems(dir = PACKS_DIR) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const pack = loadPack(e.name, dir);
    const tree = renderPack(pack);
    for (const item of pack.items) {
      out.push({
        ...item,
        pack: e.name,
        source: fs.readFileSync(path.join(dir, e.name, item.file), "utf8").replace(/\r\n/g, "\n"),
        rendered: tree[`skills/${item.front.name}/SKILL.md`],
        provenance: pack.provenance.find((p) => p.id === item.id),
      });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

const FRONT = /^---\n[\s\S]*?\n---\n/;

function files(item, lineage) {
  const place = PLACE[item.id];
  const { front, rendered, provenance } = item;
  const body = rendered.replace(FRONT, "");
  const [category, sub] = place.at;
  const meta = {
    schema: 1,
    id: item.id,
    kind: item.kind,
    title: /^# ([^:\n]+)/m.exec(body)[1].trim(),
    summary: place.summary,
    description: front.description,
    use_when: place.useWhen,
    not_for: place.notFor,
    category,
    sub,
    ...(place.also ? { also: place.also } : {}),
    tier: "curated",
    // Not reviewed by a person yet: the owner's review makes it accepted and dates it.
    status: "proposed",
    version: 1,
    since: FIRST_SHIPPED,
    checked: MOVED_ON,
    tags: { phase: place.phase, stack: ["any"], field: place.field ?? ["software"], scope: "generic", form: place.form ?? [] },
    params: PARAMS.filter((p) => body.includes(`{${p}}`)),
    needs: place.needs ?? [],
    // Declared both ways where two descriptions are close.
    ...(place.siblings ? { siblings: place.siblings } : {}),
    // Pack skills were listed to the model; presets and workflows were typed only.
    delivery: item.kind === "skill" ? "listed" : "typed",
    provenance: {
      origin: provenance.origin,
      written: "fresh",
      license: provenance.license,
      lineage,
      note: "The project's own writing, moved in from the flows packs.",
    },
    changes: [{ v: 1, date: MOVED_ON, note: "[content] Moved in from the flows pack, text unchanged." }],
    eval: { trigger: "evals/trigger.json", cases: 0, last: null, tier_reached: 0 },
  };
  return {
    dir: path.join("items", category, item.id),
    "meta.json": `${JSON.stringify(meta, null, 2)}\n`,
    "item.md": `${FRONT.exec(item.source)[0]}\n${body}`,
  };
}

/** Throws before anything is written if an item has no place, no row in the pack file or no lineage. */
function plan(items, lineageMap) {
  const problems = [];
  for (const { id, provenance } of items) {
    if (!Object.hasOwn(PLACE, id)) problems.push(`${id}: no catalog place for it in this script`);
    if (!provenance) problems.push(`${id}: no record in its pack.json`);
    const ids = lineageMap?.items?.[id];
    if (!Array.isArray(ids) || !ids.length || !ids.every((x) => /^[0-9a-f]{8}$/.test(x))) problems.push(`${id}: no lineage ids in the map (CK-70)`);
  }
  for (const id of Object.keys(PLACE)) if (!items.some((i) => i.id === id)) problems.push(`${id}: placed here but in no pack`);
  if (problems.length) throw new Error(`nothing written:\n  ${problems.join("\n  ")}`);
  return items.map((i) => files(i, lineageMap.items[i.id]));
}

const check = (catalog) => checkCatalog(catalog, { scanText, flowsHits });
const mayWaive = (id, rule) => LEGACY_36.includes(id) && (WAIVABLE.includes(rule) || (rule === "CK-90" && WAIVABLE_PAIR.includes(id)));

/** The entries of migration-exempt.json that name an item whose text is no longer the pack's: { id: { reason } }. */
export function replacedIn(catalog) {
  const file = path.join(catalog, "migration-exempt.json");
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")).replaced ?? {}) : {};
}

/** -> the findings that still fail once the waivers are written. A replaced item is not written over. */
export function migrate({ catalog, lineage }) {
  const planned = plan(packItems(), JSON.parse(fs.readFileSync(lineage, "utf8")));
  const replaced = replacedIn(catalog);
  for (const { dir, ...texts } of planned.filter((p) => !Object.hasOwn(replaced, path.basename(p.dir)))) {
    fs.mkdirSync(path.join(catalog, dir), { recursive: true });
    for (const [name, text] of Object.entries(texts)) fs.writeFileSync(path.join(catalog, dir, name), text);
  }
  const exempt = path.join(catalog, "migration-exempt.json");
  // With the list and no row, so that the check below sees what each item fails on its own.
  fs.writeFileSync(exempt, JSON.stringify({ schema: 1, items: {}, replaced }));
  const rows = {};
  for (const f of check(catalog).findings) {
    if (f.severity !== "fail" || !mayWaive(f.id, f.rule) || Object.hasOwn(replaced, f.id)) continue;
    rows[f.id] ??= new Set();
    rows[f.id].add(f.rule);
  }
  const items = Object.fromEntries(Object.keys(rows).sort().map((id) => [id, { tier: PLACE[id].tier, rules: [...rows[id]].sort() }]));
  fs.writeFileSync(exempt, `${JSON.stringify({ schema: 1, items, replaced }, null, 2)}\n`);
  for (const [name, bytes] of buildCatalog(catalog).committed) fs.writeFileSync(path.join(catalog, name), bytes);
  return check(catalog).findings.filter((f) => f.severity === "fail");
}

function main(argv) {
  const options = { catalog: path.join(ROOT, "catalog") };
  for (let i = 0; i < argv.length; i += 2) {
    const key = { "--lineage": "lineage", "--catalog": "catalog" }[argv[i]];
    if (!key || argv[i + 1] === undefined) throw new Error("usage: catalog-migrate-v1.mjs --lineage <file> [--catalog <dir>]");
    options[key] = path.resolve(argv[i + 1]);
  }
  if (!options.lineage) throw new Error("--lineage <file> is needed: the private id-to-lineage map");
  const failed = migrate(options);
  console.log(`migrated ${Object.keys(PLACE).length} pack items into ${options.catalog}`);
  for (const f of failed) console.log(`  FAIL ${f.rule} ${f.id}: ${f.message}`);
  if (failed.length) console.log(`${failed.length} finding(s) that no waiver covers`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`catalog migration: ${e.message}`);
    process.exitCode = 2;
  }
}
