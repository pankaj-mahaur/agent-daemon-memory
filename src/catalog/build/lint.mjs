// checkCatalog(srcDir): every catalog rule over one source tree. Reads only; reports all it finds
// instead of stopping at the first, and a rule that cannot run is listed, never counted as passed.
import fs from "node:fs";
import path from "node:path";
import { SOURCES_DIR } from "../../flows/sources.mjs";
import { buildCatalog, CatalogError, packageVersion, treeFindings } from "./build.mjs";
import { loadCatalog, normalise } from "./load.mjs";
import { buildLock } from "./lock.mjs";
import { buildNotices } from "./notices.mjs";
import { sizeOf } from "./index.mjs";
import { TIERS, validateBundle, validateMeta, validatePlanned, validateRenames } from "./schema.mjs";
import { FILE_RULES } from "./lint-files.mjs";
import { META_RULES } from "./lint-meta.mjs";
import { TEXT_RULES } from "./lint-text.mjs";
import { GRAPH_RULES } from "./lint-graph.mjs";
import { RECIPE_RULES } from "./recipe.mjs";
import { LATER_RULES } from "./lint-later.mjs";
import { arr, obj } from "./lint-common.mjs";

export const RULES = Object.freeze({ ...FILE_RULES, ...META_RULES, ...TEXT_RULES, ...GRAPH_RULES, ...RECIPE_RULES, ...LATER_RULES });
/** Rules that need the private sources: the forge runs them, this check cannot. */
export const FORGE_ONLY = Object.freeze(["CK-71", "CK-76", "CK-77", "CK-78"]);
/** Wired with their plainest case only; completed later. */
export const STUBS = Object.freeze(["CK-98", "CK-99", "CK-112", "CK-119", "CK-121"]);

/** Rules that run but lack a clause of their own, with the clause: a pass does not cover it. */
export const PARTIAL = Object.freeze({
  "CK-41": "the trigger words in the first 80 characters",
  "CK-68": "payload lists, the check-the-current-rule line, the late-release limit, invented experience, refusal avoidance, suggest output",
  "CK-80": "transitions against the released lock other than a return to proposed",
  "CK-82": "the 2 minor release window, the earlier deprecation record of a retired item",
  "CK-87": "the one-time waiver of a stale item",
  "CK-90": "near-duplicate bodies",
  "CK-94": "one capability listed by bundles of different stacks",
});

/** The shipped pack items moved in. The waiver file holds rows for these ids and no other. */
export const LEGACY_36 = Object.freeze([
  "adopt-repo", "audit-sweep", "backlog-grooming", "bake-off", "bearings", "commit-ship", "competitor-teardown",
  "docs-update", "figma-page", "final-review", "git-accident-recovery", "git-etiquette", "incident",
  "layman-debrief", "long-run-continuity", "nudge-loop", "preview-share", "progress-check", "recon", "refactor",
  "research", "safe-scripted-edits", "security-advisory-triage", "server-change", "server-ops-safety",
  "session-docs-sync", "ship-it", "spend-guard", "spike", "stakeholder-message", "tidy", "ui-build",
  "web-app-security-patterns", "windows-safe-commands", "worktree-lifecycle", "wrap-up",
]);
/** The only rules a row may turn into warnings; CK-90 only for the one pair that shares a source. */
export const WAIVABLE = Object.freeze(["CK-41", "CK-42", "CK-45", "CK-49", "CK-88", "CK-91"]);
export const WAIVABLE_PAIR = Object.freeze(["session-docs-sync", "docs-update"]);
const EXEMPT_FILE = "migration-exempt.json";

const mayWaive = (id, rule) => WAIVABLE.includes(rule) || (rule === "CK-90" && WAIVABLE_PAIR.includes(id));

/**
 * { rows: Map<id, Set<rule>>, findings }: only a rule a row may waive is ever in `rows`. `replaced` names the
 * pack items whose text a better one took the place of: they may differ from the pack and are waived nothing.
 */
function exemption(tree, base) {
  const rows = new Map();
  const findings = [];
  const add = (id, message) => findings.push({ rule: "legacy-36", id, message, severity: "fail" });
  if (!tree.files.has(EXEMPT_FILE)) return { rows, findings };
  let file;
  try {
    file = JSON.parse(normalise(tree.files.get(EXEMPT_FILE).toString("utf8")));
  } catch (e) {
    add(EXEMPT_FILE, `is not JSON: ${e.message}`);
    return { rows, findings };
  }
  if (file?.schema !== 1 || Object.keys(obj(file)).some((k) => !["schema", "items", "replaced"].includes(k))) add(EXEMPT_FILE, "is { schema: 1, items: { id: { tier, rules } }, replaced: { id: { reason } } }");
  const present = new Set(tree.items.map((i) => i.id));
  const replaced = obj(file?.replaced);
  if (file?.replaced !== undefined && replaced !== file.replaced) add(EXEMPT_FILE, "replaced is { id: { reason } }");
  for (const [id, row] of Object.entries(replaced)) {
    if (!LEGACY_36.includes(id)) add(id, "only the migrated pack items may be listed as replaced");
    else if (!present.has(id)) add(id, "a replaced entry for an item that is not in the tree: remove it");
    if (Object.keys(obj(row)).join() !== "reason" || typeof row.reason !== "string" || !row.reason.trim()) add(id, "a replaced entry is { reason }");
    // A review of the pack text says nothing about the text that took its place.
    const meta = obj(tree.items.find((i) => i.id === id)?.meta);
    const reviewed = meta.provenance?.reviewed_on;
    const changed = arr(meta.changes).at(-1)?.date;
    if (reviewed && changed > reviewed) add(id, `reviewed_on ${reviewed} is older than the last change, ${changed}: review the text again`);
  }
  for (const [id, row] of Object.entries(obj(file?.items))) {
    if (!LEGACY_36.includes(id)) add(id, "only the migrated pack items may have a row");
    else if (!present.has(id)) add(id, "a row for an item that is not in the tree: remove it");
    if (!TIERS.includes(row?.tier) || Object.keys(obj(row)).some((k) => !["tier", "rules"].includes(k)) || !arr(row?.rules).length) add(id, "a row is { tier, rules }");
    const gone = Object.hasOwn(replaced, id);
    if (gone) add(id, "a replaced item has no waiver: remove its row");
    for (const rule of arr(row?.rules)) {
      if (!mayWaive(id, rule)) add(id, `${rule} may not be waived`);
      // The file only shrinks: a row or a rule the main branch does not have is new.
      else if (base && !arr(base.items?.[id]?.rules).includes(rule)) add(id, `${rule} is a new waiver: this file only shrinks`);
      else if (!gone && LEGACY_36.includes(id)) rows.set(id, (rows.get(id) ?? new Set()).add(rule));
    }
  }
  return { rows, findings };
}

/** The files under evals/catalog beside the catalog, as [name, text]. */
function evalFiles(srcDir) {
  const root = path.join(srcDir, "..", "evals", "catalog");
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .sort()
    .map((file) => [`evals/catalog/${path.relative(root, file).split(path.sep).join("/")}`, fs.readFileSync(file, "utf8")]);
}

const jsonOf = (files, name) => {
  const text = files.find(([n]) => n === `evals/catalog/${name}`)?.[1];
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};

function build(srcDir, version) {
  try {
    return { ...buildCatalog(srcDir, { version, screen: false }), findings: [] };
  } catch (e) {
    return { findings: e instanceof CatalogError ? e.findings : [{ rule: "build", id: "catalog", message: e.message }] };
  }
}

function context(srcDir, options) {
  const tree = loadCatalog(srcDir);
  const version = options.version ?? packageVersion();
  const items = tree.items.filter((i) => i.meta && typeof i.meta === "object" && !Array.isArray(i.meta));
  const bundles = tree.bundles.filter((b) => b.bundle && typeof b.bundle === "object");
  const shapeHits = [
    ...items.flatMap((i) => validateMeta(i.meta).map((f) => ({ ...f, id: i.id }))),
    ...bundles.flatMap((b) => validateBundle(b.bundle).map((f) => ({ ...f, id: b.id }))),
    ...validateRenames(tree.renames).map((f) => ({ ...f, id: "renames.json" })),
    ...validatePlanned(tree.planned).map((f) => ({ ...f, id: "planned.json" })),
    ...tree.findings.filter((f) => f.rule === "CK-20"),
  ];
  let lock = null;
  try {
    lock = buildLock({ items, bundles, sizes: new Map(items.map((i) => [i.id, sizeOf(i).body + sizeOf(i).refs])), version });
  } catch {
    // The tree is too broken to hash; its own findings say how.
  }
  const sourced = items.map((i) => {
    const p = obj(i.meta.provenance);
    return { id: i.id, meta: { provenance: { ...p, upstream: arr(p.upstream).map(obj) } } };
  });
  const evals = evalFiles(srcDir);
  const released = tree.files.get("shipped-ids.lock")?.toString("utf8") ?? "";
  return {
    tree,
    files: tree.files,
    items,
    byId: new Map(items.map((i) => [i.id, i])),
    bundles,
    shapeHits,
    treeHits: treeFindings(tree),
    lock,
    notices: buildNotices(sourced, tree.licenses),
    shippedIds: new Set(released.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))),
    evalFiles: evals,
    version,
    today: options.today ?? new Date().toISOString().slice(0, 10),
    built: build(srcDir, version),
    rebuild: options.rebuild ?? (() => build(srcDir, version)),
    options: {
      roles: fs.readdirSync(path.join(SOURCES_DIR, "roles")).map((n) => n.replace(/\.md$/, "")),
      thresholds: jsonOf(evals, "thresholds.json"),
      journeys: jsonOf(evals, "journeys.json"),
      ...options,
    },
  };
}

/** Why a rule had nothing to look at this run; such a rule is reported, not passed. */
function skippedRules(ctx) {
  const o = ctx.options;
  const skipped = Object.fromEntries(FORGE_ONLY.map((r) => [r, "forge only"]));
  const skip = (rules, why) => rules.forEach((r) => (skipped[r] = why));
  if (!o.denyTerms?.length && !o.owner) skip(["CK-61"], "owner terminal only: no private deny list");
  if (!o.nightly && !o.release) skip(["CK-87"], "nightly and release only");
  if (!o.release) skip(["CK-95", "CK-96"], "release only");
  if (!ctx.built.committed) skip(["CK-84", "CK-85"], "the tree does not build");
  if (!o.graph) skip(["CK-112", "CK-121"], "stub: no hub or fallback data yet");
  if (!o.journeys) skip(["CK-119"], "stub: no evals/catalog/journeys.json yet");
  if (!o.thresholds) skip(["CK-92"], "no evals/catalog/thresholds.json here");
  if (!o.canaries) skip(["CK-97"], "test/catalog-canaries.test.mjs runs its goldens");
  return skipped;
}

/**
 * -> { findings: [{ rule, id, message, severity, waived? }], failed, warnings, waived, skipped }.
 * `options.scanText` is the personal lint of scripts/ and is required. Others: denyTerms, owner,
 * release, nightly, today, version, baseExempt, baseRenames, flowsHits, rules (to switch one off).
 */
export function checkCatalog(srcDir, options = {}) {
  if (typeof options.scanText !== "function") throw new Error("checkCatalog needs options.scanText, the personal lint scanner");
  const ctx = context(srcDir, options);
  const { rows, findings } = exemption(ctx.tree, options.baseExempt);
  const seen = new Set();
  for (const [rule, check] of Object.entries({ ...RULES, ...options.rules })) {
    let hits;
    try {
      hits = check(ctx);
    } catch (e) {
      hits = [["catalog", `the check itself failed: ${e.message}`]];
    }
    for (const [id, message, severity = "fail", pair] of hits) {
      const key = `${rule}\0${id}\0${message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const waived = pair ? rule === "CK-90" && pair.every((x) => WAIVABLE_PAIR.includes(x)) && pair.some((x) => rows.get(x)?.has(rule)) : !!rows.get(id)?.has(rule);
      findings.push({ rule, id, message, severity: waived ? "warn" : severity, ...(waived ? { waived: true } : {}) });
    }
  }
  // A tree that does not build never passes: what stopped it is a failure unless a rule already said so.
  for (const f of ctx.built.findings) {
    if (!findings.some((x) => x.severity === "fail" && x.rule === f.rule && x.id === f.id)) findings.push({ ...f, severity: "fail", unbuilt: true });
  }
  return {
    findings,
    failed: findings.filter((f) => f.severity === "fail").length,
    // Waived rows never count toward the warning budget.
    warnings: findings.filter((f) => f.severity === "warn" && !f.waived).length,
    waived: findings.filter((f) => f.waived).length,
    skipped: skippedRules(ctx),
  };
}
