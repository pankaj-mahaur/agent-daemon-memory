// The size score of a change (plugin-packs-2 plan, 4.1; decision D4). Pure: the caller brings the changed paths and, when it has
// them, the per-file line counts (git-facts.mjs numstat). PL3's gate reads this; PL1 ships the scorer and its tests.
//
// A change is big when any one holds:
//   6 or more files  |  300 or more changed lines  |  a config or schema path  |  2 or more top-level packages
// Exempt, and not counted at all: docs, tests, the plan file, generated files and lock files.
// With no base to measure from (`paths` null) the answer is "unknown", which a gate may warn about and never blocks on.

export const THRESHOLDS = Object.freeze({ files: 6, lines: 300, packages: 2 });

const DOCS = /(^|\/)(docs?|documentation)\/|\.(md|mdx|rst|adoc)$|(^|\/)(README|CHANGELOG|LICENSE|NOTICE)(\.[a-z]+)?$/i;
const TESTS = /(^|\/)(tests?|__tests__|spec|specs|testkit|fixtures|__mocks__|e2e)\/|\.(test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rb)$/i;
const GENERATED = /(^|\/)(dist|build|out|coverage|node_modules|vendor|__generated__|generated|\.next|target)\/|\.(min\.(js|css)|snap|lock|golden\.json|generated\.[a-z]+)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|go\.sum|composer\.lock|Gemfile\.lock)$/i;
const PLAN_FILE = /(^|\/)(\.agent-daemon\/plans?|plans?)\/[^/]+\.(json|md)$/i;

const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/^\.\//, "");

/** Docs, tests, the plan file and generated files do not count. */
export const isExempt = (p) => {
  const s = norm(p);
  return DOCS.test(s) || TESTS.test(s) || GENERATED.test(s) || PLAN_FILE.test(s);
};

const CONFIG = /(^|\/)api\/|schema|(^|\/)migrations?\/|\.config\.[a-z0-9]+$|(^|\/)(tsconfig|jsconfig)[^/]*\.json$|(^|\/)\.env[^/]*$|(^|\/)(Dockerfile|docker-compose[^/]*\.ya?ml)$/i;
/** A config or schema path: an API folder, a schema, migrations, `*.config.*`, and package.json when its exports changed (`exportsChanged`). */
export const isConfigPath = (p, { exportsChanged = false } = {}) => {
  const s = norm(p);
  return CONFIG.test(s) || (exportsChanged && /(^|\/)package\.json$/.test(s));
};

const WORKSPACE = new Set(["packages", "apps", "libs", "services", "modules", "crates", "plugins"]);
/**
 * The top-level package a path belongs to, or null. With `roots` (the package folders the caller found: those with their own manifest)
 * it is the longest root that holds the path. Without, only a workspace-style layout is recognised: `packages/<name>/...` (also apps, libs,
 * services, modules, crates, plugins). A plain `src/` and `scripts/` are folders of one package, not two.
 */
export function packageOf(p, roots = null) {
  const s = norm(p);
  if (Array.isArray(roots)) {
    const hit = roots.map(norm).filter((r) => r && r !== "." && (s === r || s.startsWith(`${r}/`))).sort((a, b) => b.length - a.length)[0];
    return hit ?? null;
  }
  const parts = s.split("/").filter(Boolean);
  return WORKSPACE.has(parts[0]) && parts.length > 2 ? `${parts[0]}/${parts[1]}` : null;
}

/**
 * @param {string[]|null} paths  the changed paths since the base; null when there is no base (the answer is then "unknown")
 * @param {{path: string, added?: number|null, deleted?: number|null}[]|null} [numstat]  line counts per path; null when not known
 * @param {{ exportsChanged?: boolean, packageRoots?: string[]|null }} [o]  exportsChanged: package.json's exports changed; packageRoots: see packageOf
 * @returns {{ level: "big"|"small"|"unknown", reasons: string[], files: number, lines: number|null, packages: number, exempt: number }}
 */
export function scoreChange(paths, numstat = null, { exportsChanged = false, packageRoots = null } = {}) {
  if (!Array.isArray(paths)) return { level: "unknown", reasons: ["no base to measure from"], files: 0, lines: null, packages: 0, exempt: 0 };
  const all = [...new Set(paths.map(norm).filter(Boolean))];
  const counted = all.filter((p) => !isExempt(p));
  const countedSet = new Set(counted);
  let lines = null;
  if (Array.isArray(numstat)) {
    lines = 0;
    for (const row of numstat) if (countedSet.has(norm(row?.path))) lines += (Number(row.added) || 0) + (Number(row.deleted) || 0);
  }
  const packages = new Set(counted.map((p) => packageOf(p, packageRoots)).filter(Boolean));
  const config = counted.find((p) => isConfigPath(p, { exportsChanged }));
  const reasons = [];
  if (counted.length >= THRESHOLDS.files) reasons.push(`${counted.length} files`);
  if (lines !== null && lines >= THRESHOLDS.lines) reasons.push(`${lines} changed lines`);
  if (config) reasons.push(`config or schema path (${config})`);
  if (packages.size >= THRESHOLDS.packages) reasons.push(`${packages.size} packages`);
  return { level: reasons.length ? "big" : "small", reasons, files: counted.length, lines, packages: packages.size, exempt: all.length - counted.length };
}
