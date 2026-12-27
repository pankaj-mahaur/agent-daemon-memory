// What is kept on disk about one project: the fact cache, the fingerprint that says whether it still
// holds, and the user's own confirmations (the profile). A hook may read facts through here, so this
// file walks no project tree and spawns nothing; detect.mjs does the looking.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../../packs/project-key.mjs";
import { readProjectKey } from "../../packs/project-key-read.mjs";
import { readTextInside, writeTextInside } from "../../packs/store.mjs";

/** The catalog's data: catalog/ in the repo, dist/catalog/ in the package (the same relative place). */
export const CATALOG_DATA_DIR = fileURLToPath(new URL("../../../catalog/", import.meta.url));
export const CACHE_FORMAT = 1;
export const MAX_CACHE_BYTES = 8 * 1024;
export const MAX_FILE_BYTES = 64 * 1024;
const MAX_PROFILE_BYTES = 4 * 1024;
// Manifests are counted apart, so prose and watched folders can't push a workspace's manifest out.
const MAX_MANIFESTS = 300;
const MAX_PAIRS = 40;
const MAX_PATTERNS = 100;
const MAX_PATTERN_CHARS = 200;
const MAX_WORKSPACES = 30;
const CACHE_DIR = ["state", "packs", "catalog"];
const TEAM_DIR = ".agent-daemon";

/** Files whose change can change the facts. */
export const MANIFEST_RE = /^(package(-lock)?\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|pyproject\.toml|requirements.*\.txt|Pipfile(\.lock)?|composer\.(json|lock)|Gemfile|go\.mod|Cargo\.toml|pubspec\.yaml|app\.json|eas\.json|tsconfig.*\.json|Dockerfile|(docker-)?compose\.ya?ml)$/;
export const PROSE_RE = /^(README(\.md)?|CLAUDE\.md|AGENTS\.md)$/;

/** "a|b*" as an anchored expression; `*` never crosses a folder. */
export const globRe = (pattern) => new RegExp(`^(?:${pattern.split("|").map((p) => p.replace(/[.+^${}()[\]\\?]/g, "\\$&").replace(/\*/g, "[^/]*")).join("|")})$`);

/** The first `max` bytes of a plain file (never a link or a pipe), or null. */
export function readHead(file, max = MAX_FILE_BYTES) {
  let fd = null;
  try {
    if (!fs.lstatSync(file).isFile()) return null;
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(Math.min(max, fs.fstatSync(fd).size));
    const got = fs.readSync(fd, buf, 0, buf.length, 0);
    return buf.toString("utf8", 0, got).replace(/^\uFEFF/, "");
  } catch {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

export function parseJson(text) {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

export function entriesOf(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
}

const isRealDir = (dir) => {
  try {
    return fs.lstatSync(dir).isDirectory();
  } catch {
    return false;
  }
};

/**
 * The entries of `packages:` in a pnpm-workspace.yaml. Read line by line with string methods: the
 * repository writes this file, and an expression that backtracks would stall the server.
 */
function pnpmPackages(yaml) {
  const out = [];
  let listed = false;
  for (const line of yaml.split("\n")) {
    if (!listed) {
      listed = line.trimEnd() === "packages:";
      continue;
    }
    const entry = line.trim();
    if (!entry || entry.startsWith("#")) continue;
    if (!entry.startsWith("-")) break;
    const comment = entry.indexOf("#");
    let value = entry.slice(1, comment < 0 ? entry.length : comment).trim();
    if (value.startsWith('"') || value.startsWith("'")) value = value.slice(1);
    if (value.endsWith('"') || value.endsWith("'")) value = value.slice(0, -1);
    if (value && !value.includes('"') && !value.includes("'")) out.push(value);
  }
  return out;
}

/** The workspace folders a root declares (npm, yarn or pnpm), one level deep, as sorted "a/b" paths. */
export function workspacesOf(cwd) {
  const pkg = parseJson(readHead(path.join(cwd, "package.json")) ?? "");
  const declared = Array.isArray(pkg?.workspaces) ? pkg.workspaces : pkg?.workspaces?.packages;
  const patterns = [...(Array.isArray(declared) ? declared : []), ...pnpmPackages(readHead(path.join(cwd, "pnpm-workspace.yaml")) ?? "")];
  // Each folder is listed once, however often a repository names it.
  const wanted = new Set(patterns
    .filter((p) => typeof p === "string" && p.length <= MAX_PATTERN_CHARS && !p.startsWith("!"))
    .map((p) => p.replace(/^\.\//, "").replace(/\/+$/, "").replace(/\/\*\*$/, "/*")));

  const found = new Set();
  for (const pattern of [...wanted].slice(0, MAX_PATTERNS)) {
    const parts = pattern.split("/");
    const all = parts.at(-1) === "*" || parts.at(-1) === "**";
    if (all) parts.pop();
    // Never outside the project, and no other wildcard: a repo chooses these strings.
    if (!parts.length || parts.some((p) => !p || p === "." || p === ".." || p.includes("*") || p.includes("\\") || p === "node_modules")) continue;
    if (!parts.every((_, i) => isRealDir(path.join(cwd, ...parts.slice(0, i + 1))))) continue;
    if (!all) found.add(parts.join("/"));
    else for (const e of entriesOf(path.join(cwd, ...parts))) if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") found.add([...parts, e.name].join("/"));
  }
  return [...found].sort().slice(0, MAX_WORKSPACES);
}

/** The rules and vocabulary, plus a hash of the rules so that new rules drop old facts. */
export function loadDetectData(dir = CATALOG_DATA_DIR) {
  const text = (name) => {
    try {
      return fs.readFileSync(path.join(dir, name), "utf8");
    } catch {
      return "";
    }
  };
  const rulesText = text("detect-rules.json");
  return {
    rules: parseJson(rulesText)?.rules ?? [],
    vocab: parseJson(text("vocab.json")) ?? {},
    sha: createHash("sha256").update(rulesText).digest("hex").slice(0, 16),
  };
}

/**
 * A hash over (mtime, size) of the manifests and of up to 40 prose files and watched folders, and the
 * names of the config files beside them. A folder with no manifest hashes its root names instead, so a first code file
 * is still noticed.
 */
export function fingerprint(cwd, data) {
  const names = new Set();
  const nested = new Set();
  for (const rule of data.rules) {
    for (const [type, pattern] of rule.any) {
      if (type !== "file" && type !== "dir") continue;
      const cut = pattern.lastIndexOf("/");
      if (cut < 0) names.add(pattern);
      // A wildcard watches the folder it lists; a plain nested path watches itself.
      else nested.add(pattern.slice(cut + 1).includes("*") ? pattern.slice(0, cut) : pattern);
    }
  }
  const nameRe = names.size ? globRe([...names].join("|")) : /$^/;

  const workspaces = workspacesOf(cwd);
  const manifests = [];
  const watched = [];
  const seen = [];
  for (const place of ["", ...workspaces]) {
    const at = (name) => (place ? `${place}/${name}` : name);
    for (const e of entriesOf(path.join(cwd, place))) {
      if (MANIFEST_RE.test(e.name)) manifests.push(at(e.name));
      else if (PROSE_RE.test(e.name)) watched.push(at(e.name));
      else if (nameRe.test(e.name)) seen.push(at(e.name));
    }
    for (const sub of [...nested].sort()) watched.push(at(sub));
  }
  if (!manifests.length) seen.push(...entriesOf(cwd).filter((e) => !e.name.startsWith(".")).map((e) => e.name));

  const pairs = [];
  for (const [list, max] of [[manifests, MAX_MANIFESTS], [watched, MAX_PAIRS]]) {
    const end = pairs.length + max;
    for (const rel of list) {
      if (pairs.length >= end) break;
      try {
        const st = fs.statSync(path.join(cwd, rel));
        pairs.push([rel, st.mtimeMs, st.isDirectory() ? 0 : st.size]);
      } catch {
        // not there
      }
    }
  }
  return createHash("sha256").update(JSON.stringify([data.sha, workspaces, pairs, seen])).digest("hex").slice(0, 32);
}

/** The project's key; `create` registers a folder not met before (a CLI or MCP call, never a hook). */
export function projectKeyFor(cwd, { env = process.env, create = false } = {}) {
  return readProjectKey(cwd, { env }) ?? (create && isRealDir(path.resolve(cwd)) ? packProjectKey(cwd, { create: true, env }) : null);
}

/** The facts with their evidence cut as far as the size cap needs. */
export function fitFacts(facts) {
  for (const keep of [5, 1, 0]) {
    const out = { ...facts, stack: facts.stack.map((t) => ({ ...t, evidence: t.evidence.slice(0, keep) })) };
    if (Buffer.byteLength(JSON.stringify(out)) <= MAX_CACHE_BYTES) return out;
  }
  return { ...facts, stack: [], field: [] };
}

function readState(name, env, maxBytes) {
  try {
    const r = readTextInside(adRoot({ env }), CACHE_DIR, name, { maxBytes });
    return r.ok ? parseJson(r.text) : null;
  } catch {
    return null;
  }
}

function writeState(name, value, env, maxBytes) {
  const root = adRoot({ env });
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  writeTextInside(root, CACHE_DIR, name, JSON.stringify(value), { maxBytes });
}

export function readCache(key, { env = process.env } = {}) {
  const facts = readState(`${key}.json`, env, MAX_CACHE_BYTES);
  return facts?.format === CACHE_FORMAT && Array.isArray(facts.stack) && Array.isArray(facts.field) ? facts : null;
}

export function writeCache(key, facts, { env = process.env } = {}) {
  try {
    writeState(`${key}.json`, facts, env, MAX_CACHE_BYTES);
    return true;
  } catch {
    return false; // detection still answers; the next call looks again
  }
}

/** The hook side: cached facts whose fingerprint still matches, or null. Reads only. */
export function readFacts(cwd, { env = process.env, dataDir } = {}) {
  const key = projectKeyFor(cwd, { env });
  const facts = key && readCache(key, { env });
  return facts && facts.fp === fingerprint(cwd, loadDetectData(dataDir)) ? facts : null;
}

/* The profile: tags the user added, and tags to leave out. */

const emptyProfile = () => ({ stack: [], field: [], ignore: [] });
const tagsOf = (list) => (Array.isArray(list) ? [...new Set(list.filter((t) => typeof t === "string" && /^[a-z0-9-]{1,40}$/.test(t)))].slice(0, 50) : []);
const cleanProfile = (p) => ({ stack: tagsOf(p?.stack), field: tagsOf(p?.field), ignore: tagsOf(p?.ignore) });

/** `over` wins: what it adds is no longer ignored, and what it ignores is no longer added. */
function mergeProfiles(base, over) {
  const join = (a, b, drop) => [...new Set([...a.filter((t) => !drop.includes(t)), ...b])].sort();
  return {
    stack: join(base.stack, over.stack, over.ignore),
    field: join(base.field, over.field, over.ignore),
    ignore: join(base.ignore, over.ignore, [...over.stack, ...over.field]),
  };
}

/** The team copy in the repository (only ever tags), or an empty profile. */
function teamProfile(cwd) {
  const dir = path.join(cwd, TEAM_DIR);
  if (!isRealDir(dir)) return emptyProfile();
  try {
    const r = readTextInside(dir, ["catalog"], "profile.json", { maxBytes: MAX_PROFILE_BYTES });
    return cleanProfile(r.ok ? parseJson(r.text) : null);
  } catch {
    return emptyProfile();
  }
}

const userProfile = (key, env) => cleanProfile(key ? readState(`${key}.profile.json`, env, MAX_PROFILE_BYTES) : null);

/** The tags each axis takes: the vocabulary's own words. */
function knownTags(dataDir) {
  const { vocab } = loadDetectData(dataDir);
  const stack = [...(vocab.stack ?? []), ...(vocab.signals ?? [])].filter((t) => t !== "any");
  const field = vocab.field ?? [];
  return { stack, field, ignore: [...stack, ...field] };
}

// A repository ships the team copy and these words are printed in answers, so any other word is dropped.
const onlyKnown = (profile, known) => Object.fromEntries(Object.entries(profile).map(([axis, tags]) => [axis, tags.filter((t) => known[axis].includes(t))]));

export function readProfile(cwd, { env = process.env, dataDir } = {}) {
  const known = knownTags(dataDir);
  return mergeProfiles(onlyKnown(teamProfile(cwd), known), onlyKnown(userProfile(projectKeyFor(cwd, { env }), env), known));
}

export class UnknownTagError extends Error {}

const notAProject = () => new Error("this folder is not a project (it is missing, or it is a home or root folder)");

/** `catalog profile set`: adds to the user's own profile. A tag outside the vocabulary is refused. */
export function setProfile(cwd, change, { env = process.env, dataDir } = {}) {
  const known = knownTags(dataDir);
  for (const axis of ["stack", "field", "ignore"]) {
    for (const tag of change[axis] ?? []) if (!known[axis].includes(tag)) throw new UnknownTagError(`${String(tag).slice(0, 40)} is not a ${axis === "ignore" ? "stack or field" : axis} tag`);
  }
  const key = projectKeyFor(cwd, { env, create: true });
  if (!key) throw notAProject();
  const next = mergeProfiles(userProfile(key, env), cleanProfile(change));
  writeState(`${key}.profile.json`, next, env, MAX_PROFILE_BYTES);
  return next;
}

/** `catalog profile save --project`: the only write into the repository, and only when asked. */
export function saveProjectProfile(cwd, { env = process.env, dataDir } = {}) {
  // In a home folder `.agent-daemon` is ad's own state, not a repository's.
  if (!projectKeyFor(cwd, { env, create: true })) throw notAProject();
  const dir = path.join(cwd, TEAM_DIR);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  // A repository could ship this folder as a link to somewhere else.
  if (!isRealDir(dir)) throw new Error(`${TEAM_DIR} is not a plain folder`);
  const text = `${JSON.stringify(readProfile(cwd, { env, dataDir }), null, 2)}\n`;
  return writeTextInside(dir, ["catalog"], "profile.json", text, { maxBytes: MAX_PROFILE_BYTES }).file;
}

/** Detected facts with the user's word on top. */
export function applyProfile(facts, profile) {
  const over = (list, added, make) => [...added.map(make), ...list.filter((t) => !added.includes(t.tag) && !profile.ignore.includes(t.tag))];
  return {
    ...facts,
    stack: over(facts.stack, profile.stack, (tag) => ({ tag, score: 1, evidence: ["profile"] })),
    field: over(facts.field, profile.field, (tag) => ({ tag, score: 1, confirmed: true, evidence: ["profile"] })),
  };
}
