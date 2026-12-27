// The proposal kinds the wrap-up loop writes (13 §4), their tiers and what each needs.
//
// Tier A: low risk, chosen by the first batch key. Tier B: shown as a diff or a new file; in
// the first batch too (owner decision, 9 Dec 2026: docs join the first key). Tier C changes
// what agents do (skills, rules): per item, never in a batch. Every kind is applied only by
// the user's own review command (apply.mjs, behind the review token).
//
// Phase 2 added skill-retire, rule-suggest, memory-file, recurring-mistake, memory-stale,
// backlog-item, eval-case and setup-hint. Kinds not built (guard-rule: it would reach the rules
// service, which is not trivially safe; skill-merge: two files and one undo) are refused by the
// validator with a plain reason: a model that names one is told so, nothing is stored.
//
// tier "-" (setup-hint) is text only: it has no apply and no batch. `appendOnly` kinds add a line to
// a file that other proposals add to as well, so they carry no base hash and no stored diff (the
// review shows what the apply would add, from the file as it is now); they never supersede each other.
// rule-retire, which takes one such line out again, is stored the same way.

import { PRODUCT } from "../product.mjs";
import { fromPacks } from "../packs/registry.mjs";

// ---- The registry --------------------------------------------------------------------------------------
// One row per kind. A row is data (tier, family, needs, label and a few flags) plus optional slots, the
// functions the wrap-up modules ask the row for instead of switching on the kind's name:
//   validate(raw, p, h)   the rest of schema validation, after the common fields; → {ok, p} | {ok:false, why}
//   normalize(p, raw)     a kind's small tidy-up of a validated proposal (no refusal)
//   resolve(ctx)          submit: check the target against the disk, fill base_sha256 and the diff
//   apply(ctx, token)     apply: do it (the review command only); → {ok, text, ops} | {ok:false, why}
//   undo                  {strictSig, allowRefused(rel), extraRoot(...), ourLine(cur, op), write(...)}
//   render                {detail(p, h) → line | null, view(p, h) → [extra lines]}: what the review shows beyond the generic line
//   target                {base(cwd, p, env), text(...), diff(...), preview(cwd, p)}: what the target is on disk now (targets.mjs; the core kinds keep theirs there)
//   screen(p)             content screen: {risks:[], flags:[]} beyond the generic text screen
//   schemaText            the line that states the kind to the model (SCHEMA_TEXT is assembled from these)
//   counts                "learning" | "other": which wrap-up cap a proposal counts against (pack kinds)
//   overflowHint(dropped) what submit says about this kind's proposals the per-session cap left out (pack kinds)
// Flags: evidence:false (no quotes needed), steers (what it writes steers future agents), keyBy ("new" |
// "target": what a rejection and a repeat are keyed by), writesMemory (the review shows the memory file path).
// The core kinds' slot functions are bound by the module that owns the code (bindKind), so this file stays
// a leaf. A pack adds rows through its own src/packs/<pack>/index.mjs `kinds`: a row defines a new kind, an
// `{augment:[names], validate?, resolve?, dedupe?, beforeApply?, afterApply?}` row adds checks (beforeApply: a last check at apply, before the write; dedupe: a new-skill draft the check says repeats an existing skill, which the resolver then turns into an edit of it) or a post-apply step to existing ones.

const CORE = {
  "skill-new": { tier: "C", family: "skill", needs: "body", label: "new skill", steers: true, keyBy: "new" },
  "skill-update": { tier: "C", family: "skill", needs: "edits", label: "skill edit", steers: true },
  "skill-lesson": { tier: "C", family: "skill", needs: "append", label: "skill lesson", steers: true },
  "doc-update": { tier: "B", family: "doc", needs: "edits", label: "doc edit" },
  "doc-new": { tier: "B", family: "doc", needs: "body", label: "new doc", keyBy: "new" },
  learning: { tier: "A", family: "learning", needs: "text", label: "note", writesMemory: true },
  handoff: { tier: "A", family: "handoff", needs: "body", label: "handoff", evidence: false },
  "test-gap": { tier: "A", family: "test-gap", needs: "text", label: "test gap", evidence: false },
  "skill-retire": { tier: "C", family: "skill", needs: "retire", label: "skill retire", steers: true, keyBy: "target" },
  "rule-suggest": { tier: "C", family: "rule", needs: "rule", label: "rule", appendOnly: true, noSupersede: true, steers: true },
  // A memory file is read by future agents at session start: it steers them like a rule does, so it is tier C (never batch).
  "memory-file": { tier: "C", family: "memory", needs: "text", label: "memory file", noSupersede: true, steers: true, writesMemory: true },
  "recurring-mistake": { tier: "A", family: "learning", needs: "ref", label: "recurring mistake", refTarget: true, keyBy: "target", writesMemory: true },
  "memory-stale": { tier: "A", family: "memory", needs: "ref", label: "stale note", refTarget: true, keyBy: "target" },
  "backlog-item": { tier: "A", family: "backlog", needs: "text", label: "backlog item", appendOnly: true, noSupersede: true },
  "eval-case": { tier: "B", family: "eval", needs: "eval", label: "eval case", keyBy: "target" },
  "setup-hint": { tier: "-", family: "hint", needs: "text", label: "setup hint", noSupersede: true, evidence: false },
  // Takes out a rule line an accepted rule-suggest added, once its cause is gone.
  "rule-retire": { tier: "C", family: "rule", needs: "text", label: "rule retire", appendOnly: true, noSupersede: true, steers: true },
};

export const NOT_BUILT = Object.freeze(["guard-rule", "skill-merge", "correction"]);
export const SLOTS = Object.freeze(["validate", "normalize", "resolve", "apply", "undo", "render", "screen", "target"]);
const TIERS = ["A", "B", "C", "-"];
const NEEDS = ["text", "rule", "ref", "eval", "body", "edits", "append", "retire"];
const NAME = /^[a-z][a-z0-9-]{1,30}$/;
const ROW_KEYS = new Set(["name", "replaces", "tier", "family", "needs", "label", "counts", "schemaText", "appendOnly", "noSupersede", "refTarget", "evidence", "steers", "keyBy", "writesMemory", "overflowHint", ...SLOTS]);

/** The core kinds a pack row may replace whole, and the pack that may: the handoff pack's v2 notes body replaces the free-text handoff. */
const REPLACEABLE = Object.freeze({ handoff: "handoff" });
/** The keep order of a session's tiers when it has more proposals than the limit allows: A first, a text-only hint last. */
const TIER_ORDER = Object.freeze(["A", "B", "C", "-"]);

const coreRows = new Map(Object.entries(CORE).map(([k, v]) => [k, v]));
let KINDS_NOW = Object.freeze({});
let AUGMENTS_NOW = Object.freeze([]);
/** Test seam (node --test only): [{ pack, kind }] augment rows left out, for the life of one test file (dropAugmentsForTest). */
const DROPPED = [];
/** name → row, core kinds first, then each pack's, in the plan's pack order. Live: a test registration rebuilds it. */
export let KINDS = KINDS_NOW;
export let KIND_NAMES = Object.freeze([]);

/** Throws on a malformed pack row: a pack's own index file is repository code, so a bad row is a bug to fail loudly on. */
function checkPackRow(row, pack, taken) {
  const where = `pack ${pack}: kind ${JSON.stringify(row?.name)}`;
  if (typeof row.name !== "string" || !NAME.test(row.name)) throw new Error(`${where}: the name is lower-case letters, digits and hyphens`);
  if (taken.has(row.name) || NOT_BUILT.includes(row.name)) throw new Error(`${where}: that name is taken`);
  for (const k of Object.keys(row)) if (!ROW_KEYS.has(k)) throw new Error(`${where}: unknown field ${k}`);
  if (!TIERS.includes(row.tier)) throw new Error(`${where}: tier is A, B, C or -`);
  if (!NEEDS.includes(row.needs) && typeof row.validate !== "function") throw new Error(`${where}: needs is one of ${NEEDS.join(", ")}, or the row brings its own validate`);
  for (const k of ["family", "label", "schemaText"]) if (typeof row[k] !== "string" || !row[k]) throw new Error(`${where}: ${k} is required`);
  if (row.counts !== "learning" && row.counts !== "other") throw new Error(`${where}: counts is "learning" or "other"`);
  if (row.overflowHint !== undefined && typeof row.overflowHint !== "function") throw new Error(`${where}: overflowHint has the wrong type`);
  for (const k of SLOTS) if (row[k] !== undefined && typeof row[k] !== (k === "undo" || k === "render" || k === "target" ? "object" : "function")) throw new Error(`${where}: ${k} has the wrong type`);
}

const isAugment = (item) => !!item && Array.isArray(item.augment);
const AUGMENT_KEYS = new Set(["augment", "validate", "resolve", "dedupe", "beforeApply", "afterApply"]);
const AUGMENT_PHASES = Object.freeze(["validate", "resolve", "dedupe", "beforeApply", "afterApply"]);
/**
 * The only fields a resolve augment may add to a proposal (`{ ok: true, stamp: { gate } }`): data the record's signature then covers. Each has
 * its OWNER, the one pack that may stamp it, and the kinds the stamped proposal may be (after any rewrite): another pack's stamp, or a stamp on
 * another kind, is dropped.
 */
export const STAMPS = Object.freeze({ gate: Object.freeze({ pack: "evolve", kinds: Object.freeze(["skill-update", "skill-lesson"]) }) });
export const STAMP_KEYS = Object.freeze(Object.keys(STAMPS));

/** Throws on a malformed augment row: the same strictness as a kind row (unknown key, wrong type, no function, an unknown kind). */
function checkAugmentRow(item, pack, rows) {
  const where = `pack ${pack}: augment ${JSON.stringify(item.augment)}`;
  for (const k of Object.keys(item)) if (!AUGMENT_KEYS.has(k)) throw new Error(`${where}: unknown field ${k}`);
  if (item.augment.length === 0 || item.augment.length > 16) throw new Error(`${where}: name one to sixteen kinds`);
  for (const n of item.augment) {
    if (typeof n !== "string" || !rows.has(n)) throw new Error(`${where}: augments an unknown kind ${JSON.stringify(n)}`);
  }
  for (const ph of AUGMENT_PHASES) if (item[ph] !== undefined && typeof item[ph] !== "function") throw new Error(`${where}: ${ph} has the wrong type`);
  if (!AUGMENT_PHASES.some((ph) => typeof item[ph] === "function")) throw new Error(`${where}: it has no function (validate, resolve, dedupe, beforeApply or afterApply)`);
}

/** A deep-frozen copy: what an augment is handed, so it can read a proposal and never change the one the loop keeps. */
export function frozenCopy(value) {
  const copy = structuredClone(value);
  const freeze = (o) => {
    if (o && typeof o === "object" && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const v of Object.values(o)) freeze(v);
    }
    return o;
  };
  return freeze(copy);
}

/**
 * A replacing row keeps the D6 load limit of the kind it takes over: it still counts against the 3 non-learning proposals of a session
 * (counts "other"), and it is not demoted below the core row in the keep order (tier A first, then B, C). A later edit to the handoff row
 * cannot quietly move handoffs out of the cap or to the front of the drop order.
 */
export function checkReplacement(item, core, pack) {
  const name = JSON.stringify(item.name);
  if (item.counts !== "other") throw new Error(`pack ${pack}: kind ${name}: a replacing row must count as "other" (it stays inside the per-session limit of non-learning proposals)`);
  if (TIER_ORDER.indexOf(item.tier) < 0 || TIER_ORDER.indexOf(item.tier) > TIER_ORDER.indexOf(core?.tier)) throw new Error(`pack ${pack}: kind ${name}: a replacing row's tier ${item.tier} is below the core row's ${core?.tier}`);
}

function rebuild(extra = []) {
  const items = [...fromPacks("kinds"), ...extra];
  const rows = new Map(coreRows);
  const replaced = new Set();
  for (const { pack, item } of items) {
    if (isAugment(item)) continue;
    // `replaces: true` takes over a core kind of the same name whole (the handoff pack's v2 body replaces the free-text one): the row
    // brings every slot it needs, and none of the core row's functions carry over. Only a core kind can be replaced, never another pack's.
    // Only the reviewed pairs below can replace a core kind (a pack row is repository code, but a core kind's rules are not any pack's to take), and only once.
    const replaces = item.replaces === true && REPLACEABLE[item.name] === pack && !replaced.has(item.name);
    if (item.replaces !== undefined && !replaces) throw new Error(`pack ${pack}: kind ${JSON.stringify(item.name)}: replaces is not allowed here (the reviewed pairs: ${Object.entries(REPLACEABLE).map(([k, v]) => `${k} by ${v}`).join(", ")}; once each)`);
    if (replaces) {
      checkReplacement(item, rows.get(item.name), pack);
      replaced.add(item.name);
    }
    checkPackRow(item, pack, replaces ? new Map() : rows);
    rows.set(item.name, { ...item, pack });
  }
  const aug = [];
  for (const { pack, item } of items) {
    if (!isAugment(item)) continue;
    checkAugmentRow(item, pack, rows);
    for (const n of item.augment) {
      if (DROPPED.some((d) => d.pack === pack && d.kind === n)) continue;
      aug.push({ pack, kind: n, validate: item.validate, resolve: item.resolve, dedupe: item.dedupe, beforeApply: item.beforeApply, afterApply: item.afterApply });
    }
  }
  // No prototype: a kind name is looked up as an own key only ("toString" is not a kind).
  KINDS_NOW = Object.freeze(Object.assign(Object.create(null), Object.fromEntries(rows)));
  AUGMENTS_NOW = Object.freeze(aug);
  KINDS = KINDS_NOW;
  KIND_NAMES = Object.freeze([...rows.keys()]);
}
rebuild();

/**
 * Bind the core kinds' functions for one slot: `bindKind("apply", { "skill-new": fn, ... })`. Called once, at load, by the module
 * that owns the code. A row that already brings the slot itself (a pack's) is left alone.
 */
export function bindKind(slot, table) {
  if (!SLOTS.includes(slot) && slot !== "schemaText") throw new Error(`bindKind: unknown slot ${slot}`);
  for (const [kind, fn] of Object.entries(table)) {
    const row = coreRows.get(kind);
    if (!row) throw new Error(`bindKind: no core kind ${kind}`);
    if (row[slot] === undefined) row[slot] = fn;
  }
}

/**
 * Which wrap-up cap a proposal counts against: "learning" (a learning or a recurring mistake: never capped by the non-learning cap) or
 * "other". A pack's row says so itself (`counts`); a core kind is a learning when its family is `learning`. memory-file and
 * memory-stale (family `memory`) count as "other".
 */
export const countClass = (kind) => KINDS[kind]?.counts ?? (KINDS[kind]?.family === "learning" ? "learning" : "other");

/** How a kind ranks when a session has more of them than the cap allows: tier A first, then B, then C, a text-only hint last. */
export const tierRank = (kind) => TIER_ORDER.indexOf(KINDS[kind]?.tier ?? "C");

/** What the review's digest calls a kind's group: the pack that brought it, else the family in plain words ("skills", "docs", "notes"). */
const GROUP = { skill: "skills", doc: "docs", learning: "notes", memory: "memory", handoff: "handoff", "test-gap": "test gaps", rule: "rules", backlog: "backlog", eval: "evals", hint: "hints" };
export const digestGroup = (kind) => KINDS[kind]?.pack ?? GROUP[KINDS[kind]?.family] ?? KINDS[kind]?.family ?? "other";

/** The row's function (or table) for a slot; undefined when the kind has none. */
export const slotOf = (kind, slot) => KINDS[kind]?.[slot];
/** The augment rows' functions for one phase ("validate" | "resolve" | "dedupe" | "beforeApply" | "afterApply") on one kind, in pack order. */
export const augmentsFor = (kind, phase) => AUGMENTS_NOW.filter((a) => a.kind === kind && typeof a[phase] === "function").map((a) => a[phase]);
/** The same rows with the pack each came from: [{ pack, fn }]. */
export const augmentEntriesFor = (kind, phase) => AUGMENTS_NOW.filter((a) => a.kind === kind && typeof a[phase] === "function").map((a) => ({ pack: a.pack, fn: a[phase] }));

/**
 * Test seam: add pack-shaped rows for the life of one test file (node --test only; production reads the packs' index files).
 * → a function that takes them out again.
 */
export function registerKindsForTest(items, pack = "test") {
  if (!process.env.NODE_TEST_CONTEXT) throw new Error("registerKindsForTest needs node --test");
  const extra = (items ?? []).map((item) => ({ pack, item }));
  EXTRA.push(...extra);
  try {
    rebuild(EXTRA);
  } catch (e) {
    for (const x of extra) EXTRA.splice(EXTRA.indexOf(x), 1);
    throw e;
  }
  return () => {
    for (const e of extra) EXTRA.splice(EXTRA.indexOf(e), 1);
    rebuild(EXTRA);
  };
}
const EXTRA = [];

/**
 * Test seam: leave one pack's augment rows on one kind out (node --test only), so a test of the wrap-up engine's own mechanics for that kind
 * (what a retire does to the folder, say) is not also a test of the pack's policy about it, which has tests of its own. → the function that puts them back.
 */
export function dropAugmentsForTest(pack, kind) {
  if (!process.env.NODE_TEST_CONTEXT) throw new Error("dropAugmentsForTest needs node --test");
  const d = { pack, kind };
  DROPPED.push(d);
  rebuild(EXTRA);
  return () => {
    DROPPED.splice(DROPPED.indexOf(d), 1);
    rebuild(EXTRA);
  };
}

/** The kinds the model is told about, one schema line each, in registry order. */
export const schemaLines = () => KIND_NAMES.map((k) => KINDS[k].schemaText).filter((t) => typeof t === "string");

export const tierOf = (kind) => KINDS[kind]?.tier ?? "C";
/** What the first batch key may choose: tier A and B (docs included). Never tier C, never a text-only hint. */
export const batchable = (kind) => ["A", "B"].includes(tierOf(kind));
/** A kind that is only ever shown to the user: nothing in it is applied. */
export const textOnly = (kind) => tierOf(kind) === "-";

/** Plain words for `review --kind <word>`: a kind, or a family (skills, docs, notes). */
export function kindsOfWord(word) {
  const w = String(word ?? "").toLowerCase().replace(/s$/, "");
  const alias = { note: "learning", correction: "learning", doc: "doc", skill: "skill", handoff: "handoff", "test-gap": "test-gap", testgap: "test-gap", retire: "skill-retire", rule: "rule", mistake: "recurring-mistake", stale: "memory-stale", memory: "memory", backlog: "backlog", eval: "eval", hint: "hint", setup: "setup-hint" };
  const fam = Object.hasOwn(alias, w) ? alias[w] : w;
  return KIND_NAMES.filter((k) => k === w || k === fam || KINDS[k].family === fam);
}

// Files and places a proposal may never name (13 §4): hooks, settings, MCP configs, CI,
// package scripts, secrets, git internals, ad's managed blocks, the plugin's own files.
const REFUSED_PATH = [
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)\.github\/workflows(\/|$)/i,
  /(^|\/)\.gitlab-ci\.ya?ml$/i,
  /(^|\/)(settings|settings\.local)\.json$/i,
  /(^|\/)\.claude\/(hooks|settings)/i,
  /(^|\/)\.codex(\/|$)/i,
  /(^|\/)\.mcp\.json$/i,
  /(^|\/)(mcp|hooks)\.json$/i,
  /(^|\/)package(-lock)?\.json$/i,
  /(^|\/)(pnpm-lock|yarn\.lock|Makefile|Dockerfile)/i,
  /(^|\/)\.agent-daemon(\/|$)/i,
  /(^|\/)(CLAUDE|AGENTS|GEMINI)\.md$/i,
  new RegExp(`(^|/)${PRODUCT.package}(/|$)`, "i"),
  /(^|\/)node_modules(\/|$)/i,
];
export const refusedPath = (rel) => REFUSED_PATH.some((re) => re.test(String(rel).replace(/\\/g, "/")));

/** Where a doc proposal may write: the repository's docs. */
export const DOC_FOLDERS = Object.freeze(["docs", "doc", "documentation"]);
export const DOC_EXT = /\.(md|mdx|markdown|txt|rst)$/i;
/** Root-level docs a doc-update may edit (a README, a CHANGELOG, a contributing guide). */
export const ROOT_DOCS = /^(README|CHANGELOG|CHANGES|HISTORY|CONTRIBUTING|SECURITY|SUPPORT|RELEASING|MIGRATION|UPGRADING)(\.[A-Za-z0-9]+)?$/i;
export const SKILL_NAME = /^[a-z0-9][a-z0-9-]{1,62}$/;
