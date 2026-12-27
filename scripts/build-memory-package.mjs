#!/usr/bin/env node
// Build the agent-daemon-memory npm package (P5.3) from the runtime's sources.
//   node scripts/build-memory-package.mjs [--out <package dir>]
// Default out: packages/agent-daemon-memory (its dist/ and LICENSE are ignored by
// git). With --out, a full package folder is written there (package.json,
// README.md, LICENSE, dist/), which is what the tests pack.
//
// dist/ is the import closure of the CLI, the memory server, the hook dispatcher
// and the migrate job it starts, copied with
// their runtime-relative paths, plus dist/cli.mjs (the bin) and dist/package.json
// (name and version, read by the code at run time). The closure must not reach
// ad's engine, harness or terminal UI, and may import only node:*, the two
// approved parsers, and better-sqlite3 as an optional driver (node:sqlite is used
// when it is missing).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT } from "../src/product.mjs";
import { VERIFY_PACK_SKILLS } from "../src/memory-install/verify-pack.mjs";
import { packSkillSource, packSkills, readPackSkill, stampVersion } from "../src/packs/skills.mjs";
import { buildCatalog } from "../src/catalog/build/build.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = RUNTIME;
const TEMPLATE = path.join(REPO, "package");
// The hook dispatcher and the migrate job it starts by path (memory/no-migrate.mjs)
// run from every shipped tree: the npm dist (through the stable launcher, L3) and
// the plugin's server/. Their closure may need no npm package but better-sqlite3.
// The detached jobs a hook starts by file path (no import reaches them): the migration,
// recall's repo-context job (plan L6) and the rules snapshot's refresh (L7, run by the
// launcher from the guard copy).
export const HOOK_ENTRIES = ["bin/hook.mjs", "src/memory/migrate-job.mjs", "src/memory/recall-context-job.mjs", "src/memory/guards-refresh-job.mjs"];
// The stable launcher is copied out of the dist by install (memory/launch/), not imported.
export const API_ENTRIES = ["src/api/index.mjs", "src/api/hooks.mjs", "src/api/cli.mjs", "src/api/mcp.mjs", "src/api/text.mjs"];
export const ENTRIES = ["src/memory-install/cli.mjs", "src/mcp/memory-server.mjs", ...HOOK_ENTRIES, "src/memory/launch/run.mjs", "bin/verify.mjs", "bin/packs.mjs", "bin/catalog.mjs", ...API_ENTRIES];
export const ALLOWED_BARE = new Set(["jsonc-parser", "smol-toml", "better-sqlite3"]);
// The brand zone (all of engine/, attribution.mjs included), the harness and the
// terminal UI never ship in the memory product (MCP launch plan, invariant 7).
// The runtime-only code `ad doctor` (cmdDoctor) imports stays out as well (L8b, T18): the
// full CLI, the token instrument and the accounts code.
export const FORBIDDEN = [/^src\/engine\//, /^src\/harness\//, /^src\/tui\//, /^src\/cli-full\.mjs$/, /^src\/instrument\.mjs$/, /^src\/auth\//];
const FORBIDDEN_BARE = new Set(["@openai/codex", "chokidar"]);

// import … from "x"; import "x"; export … from "x"; import("x") with a literal.
// Never right after a quote: the string "import" (a provenance value) is no statement.
const SPEC_RE = /(?:^|[^\w$."'`])(?:import|export)\s*(?:[\w${},*\s]+?\s*from\s*)?["']([^"']+)["']|(?:^|[^\w$."'`])import\(\s*["']([^"']+)["']\s*\)/g;

// new URL("./x.mjs", import.meta.url) (quotes or backticks; .mjs, .cjs, .js): a child script spawned or run as a worker by path.
const CHILD_RE = /new\s+URL\(\s*(["'`])(\.{1,2}\/[^"'`$]+\.(?:mjs|cjs|js))\1\s*,\s*import\.meta\.url\s*\)/g;

/** Child scripts a source file starts by path (comments stripped first). */
export function childScripts(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  return [...code.matchAll(CHILD_RE)].map((m) => m[2]);
}

/** Every specifier a source file imports (comments stripped first). */
export function specifiers(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  return [...code.matchAll(SPEC_RE)].map((m) => m[1] ?? m[2]);
}

/**
 * The files the entries reach, runtime-relative with "/" separators.
 * @returns {{files: string[], bare: string[], problems: string[]}}
 */
export function closure(entries = ENTRIES, root = RUNTIME) {
  const seen = new Set();
  const bare = new Set();
  const problems = [];
  const queue = entries.map((e) => path.join(root, e));
  while (queue.length) {
    const file = queue.pop();
    const rel = path.relative(root, file).split(path.sep).join("/");
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (FORBIDDEN.some((re) => re.test(rel))) problems.push(`${rel} is outside the memory package's allowed code`);
    let src;
    try {
      src = fs.readFileSync(file, "utf8");
    } catch {
      problems.push(`${rel} is imported but missing`);
      continue;
    }
    for (const child of childScripts(src)) queue.push(path.resolve(path.dirname(file), child));
    for (const spec of specifiers(src)) {
      if (spec.startsWith("node:")) continue;
      if (spec.startsWith(".")) {
        queue.push(path.resolve(path.dirname(file), spec.split("?")[0]));
        continue;
      }
      const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
      bare.add(name);
      if (FORBIDDEN_BARE.has(name)) problems.push(`${rel} imports ${name}`);
      else if (!ALLOWED_BARE.has(name)) problems.push(`${rel} imports ${name}, which the package doesn't depend on`);
    }
  }
  return { files: [...seen].sort(), bare: [...bare].sort(), problems };
}

const BIN = `#!/usr/bin/env node
// agent-daemon-memory: the npm bin (built by scripts/build-memory-package.mjs).
import { main } from "./src/memory-install/cli.mjs";
const code = await main();
if (code !== null) process.exitCode = code;
`;

// The published package carries no test stand-ins: gate-env.mjs ships with its seam switch
// replaced by a constant false (src/memory/gate-env.mjs, between the @test-seams markers).
export const GATE_ENV = "src/memory/gate-env.mjs";
// \r?\n: a Windows checkout may have CRLF line ends.
const SEAMS_RE = /\/\/ @test-seams-begin\r?\n[\s\S]*?\/\/ @test-seams-end\r?\n/;
export function stripSeams(text) {
  if (!SEAMS_RE.test(text)) throw new Error(`${GATE_ENV}: @test-seams markers missing`);
  const out = text.replace(SEAMS_RE, "export const seamsOn = () => false;\nexport const testRunner = () => false;\n");
  if (/armTestSeams|@test-seams|\barmed\b/.test(out)) throw new Error(`${GATE_ENV}: seams left after the strip`);
  return out;
}

/** Copy one runtime file into a build, without the test seams. */
/**
 * The packs' skills as data (src/packs/skills.mjs): dist/pack-skills/<name>/SKILL.md and references/*.md, the source setup copies into
 * Codex's skills folder. Only the registered skills, only those files. → the files written (dist-relative).
 */
export function writePackSkillsData(dist) {
  const written = [];
  const { version } = JSON.parse(fs.readFileSync(path.join(TEMPLATE, "package.json"), "utf8"));
  for (const skill of packSkills()) {
    const src = packSkillSource(REPO, skill);
    if (!src) throw new Error(`pack skill ${skill.name}: no ${skill.dir}/SKILL.md`);
    for (const f of readPackSkill(src)) {
      const dest = path.join(dist, "pack-skills", skill.name, f.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, stampVersion(f.text, version));
      written.push(`pack-skills/${skill.name}/${f.path}`);
    }
  }
  return written;
}

export function copyRuntimeFile(rel, dest) {
  if (rel.split(path.sep).join("/") === GATE_ENV) fs.writeFileSync(dest, stripSeams(fs.readFileSync(path.join(RUNTIME, rel), "utf8")));
  else fs.copyFileSync(path.join(RUNTIME, rel), dest);
}

/**
 * The verification pack's skills as data (verification plan D12): dist/verify-pack/<skill>/
 * SKILL.md and references/*.md, the source setup copies into a host's own skills folder.
 * Only the six pack folders, only those files. → the files written (dist-relative).
 */
export function writeVerifyPack(dist, { src = path.join(REPO, "skills", "verify") } = {}) {
  const written = [];
  for (const skill of VERIFY_PACK_SKILLS) {
    const from = path.join(src, skill);
    const put = (rel) => {
      const dest = path.join(dist, "verify-pack", skill, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(from, rel), dest);
      written.push(`verify-pack/${skill}/${rel.split(path.sep).join("/")}`);
    };
    put("SKILL.md");
    let refs = [];
    try {
      refs = fs.readdirSync(path.join(from, "references"), { withFileTypes: true }).filter((e) => e.isFile() && /^[\w.-]+\.md$/.test(e.name)).map((e) => e.name).sort();
    } catch {
      // a skill without references
    }
    for (const n of refs) put(path.join("references", n));
  }
  return written;
}

/**
 * The catalog's shipped data under <dir>/catalog/: the npm dist and the Claude Code plugin get
 * the same bytes from the same build. → the files written (dir-relative).
 */
export function writeCatalogData(dir, { src = path.join(REPO, "catalog") } = {}) {
  const written = [];
  for (const [name, bytes] of buildCatalog(src).files) {
    const dest = path.join(dir, "catalog", name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
    written.push(`catalog/${name}`);
  }
  return written;
}

/**
 * The project trees behind the detection tests, as <dir>/catalog/contract/: a host app's contract test
 * runs them through its pinned copy of the npm package. The plugin has no use for them.
 */
export function writeCatalogContract(dir, { src = path.join(REPO, "test", "fixtures", "catalog", "detect") } = {}) {
  const dest = path.join(dir, "catalog", "contract");
  fs.mkdirSync(dest, { recursive: true });
  return fs
    .readdirSync(src)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      fs.copyFileSync(path.join(src, name), path.join(dest, name));
      return `catalog/contract/${name}`;
    });
}

export function build({ out = TEMPLATE } = {}) {
  const c = closure();
  if (c.problems.length) throw new Error(`memory package closure:\n  ${c.problems.join("\n  ")}`);
  const tpl = JSON.parse(fs.readFileSync(path.join(TEMPLATE, "package.json"), "utf8"));
  const runtimeVersion = JSON.parse(fs.readFileSync(path.join(RUNTIME, "package.json"), "utf8")).version;
  if (tpl.version !== runtimeVersion) throw new Error(`package/package.json is ${tpl.version}, the runtime ${runtimeVersion}: bump them together`);
  const dist = path.join(out, "dist");
  fs.rmSync(dist, { recursive: true, force: true });
  for (const rel of c.files) {
    const dest = path.join(dist, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyRuntimeFile(rel, dest);
  }
  const pack = [...writeVerifyPack(dist), ...writePackSkillsData(dist), ...writeCatalogData(dist), ...writeCatalogContract(dist)];
  fs.writeFileSync(path.join(dist, "cli.mjs"), BIN);
  fs.writeFileSync(path.join(dist, "package.json"), JSON.stringify({ name: tpl.name, version: tpl.version, type: "module", private: true }, null, 2) + "\n");
  if (path.resolve(out) !== TEMPLATE) {
    fs.copyFileSync(path.join(TEMPLATE, "package.json"), path.join(out, "package.json"));
    fs.copyFileSync(path.join(TEMPLATE, "README.md"), path.join(out, "README.md"));
  }
  fs.copyFileSync(path.join(REPO, "LICENSE"), path.join(out, "LICENSE"));
  return { out, files: c.files.length + 2 + pack.length, version: tpl.version };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--out");
  const r = build({ out: i > 0 ? path.resolve(process.argv[i + 1]) : TEMPLATE });
  console.log(`${PRODUCT.package} ${r.version}: ${r.files} files in ${r.out}`);
}
