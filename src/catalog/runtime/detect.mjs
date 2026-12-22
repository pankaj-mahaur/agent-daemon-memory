// What a project is built with and what it is about, read from its files: the rules are data
// (detect-rules.json). No git, no process, no network, never throws; when in doubt a tag is left out.
// Only CLI and MCP calls run this. A hook reads the cache through profile.mjs.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listFiles } from "../../verify/detect.mjs";
import { HOSTS } from "./hosts.mjs";
import {
  CACHE_FORMAT, MANIFEST_RE, PROSE_RE, entriesOf, fingerprint, fitFacts, globRe, loadDetectData, parseJson,
  projectKeyFor, readCache, readHead, workspacesOf, writeCache,
} from "./profile.mjs";

const COUNTS_AT = 0.5;
const PROSE_BYTES = 2048;
/** What the agent setup says about a project is only a hint. */
const AGENT_WEIGHT = 0.2;
/** A matcher above this is hard evidence; a field reached only by weaker ones is unconfirmed. */
const SOFT_WEIGHT = 0.3;
const INSTRUCTIONS = Object.values(HOSTS).filter((h) => h.live).map((h) => h.instructions);

const atLeast = (score, min) => score >= min - 1e-9;
const round = (n) => Math.round(n * 1000) / 1000;
const pyName = (name) => name.toLowerCase().replace(/_/g, "-");

/** Package names from pyproject.toml, requirements files and a Pipfile. */
function pythonDeps(base, names) {
  const out = new Map();
  const add = (name, file) => name && !out.has(pyName(name)) && out.set(pyName(name), file);
  const spec = (s) => /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(s)?.[1];
  for (const file of names) {
    if (/^requirements.*\.txt$/.test(file)) {
      for (const line of (readHead(path.join(base, file)) ?? "").split("\n")) add(spec(line), file);
    } else if (file === "pyproject.toml" || file === "Pipfile") {
      let table = "";
      let inList = false;
      for (const line of (readHead(path.join(base, file)) ?? "").split("\n")) {
        const head = /^\s*\[([^\]=]+)\]\s*(#.*)?$/.exec(line);
        if (head) {
          table = head[1].trim();
          inList = false;
          continue;
        }
        const keyed = /(packages|dependencies)$/.test(table) && table !== "project.optional-dependencies" && table !== "dependency-groups";
        if (keyed) add(/^\s*["']?([A-Za-z0-9][A-Za-z0-9._-]*)["']?\s*=/.exec(line)?.[1], file);
        const listed = table === "project.optional-dependencies" || table === "dependency-groups" || (table === "project" && (inList || /^\s*dependencies\s*=/.test(line)));
        if (!listed) continue;
        for (const m of line.matchAll(/"([^"]*)"|'([^']*)'/g)) add(spec(m[1] ?? m[2]), file);
        // Brackets inside quotes (an extra, "pkg[extra]") do not open or close the list.
        const bare = line.replace(/"[^"]*"|'[^']*'/g, "");
        if (bare.includes("[")) inList = true;
        if (bare.includes("]")) inList = false;
      }
    }
  }
  return out;
}

/** Everything one folder (the root, or a workspace) offers the matchers. `files` are relative to it. */
function lookAt(base, files) {
  const listed = new Map();
  const list = (sub) => {
    if (!listed.has(sub)) listed.set(sub, entriesOf(path.join(base, sub)));
    return listed.get(sub);
  };
  const names = list("").filter((e) => e.isFile()).map((e) => e.name);
  const pkg = names.includes("package.json") ? parseJson(readHead(path.join(base, "package.json")) ?? "") : null;
  const npm = new Set(["dependencies", "devDependencies", "peerDependencies"].flatMap((k) => Object.keys(pkg?.[k] ?? {})));

  const prose = [];
  const say = (file, text, agent = false) => text && prose.push({ file, text: String(text).slice(0, PROSE_BYTES), agent });
  for (const name of names.filter((n) => PROSE_RE.test(n))) say(name, readHead(path.join(base, name), PROSE_BYTES), INSTRUCTIONS.includes(name));
  say("package.json", typeof pkg?.description === "string" ? pkg.description : null);
  if (names.includes("pyproject.toml")) say("pyproject.toml", /^description\s*=\s*["'](.*)["']/m.exec(readHead(path.join(base, "pyproject.toml")) ?? "")?.[1]);

  // Manifests, settings files and the readme are not what the project is written in.
  const ext = new Map();
  let counted = 0;
  for (const file of files) {
    const name = file.slice(file.lastIndexOf("/") + 1);
    if (name.startsWith(".") || MANIFEST_RE.test(name) || PROSE_RE.test(name) || /\.config\.[a-z]+$/.test(name)) continue;
    counted++;
    const e = path.extname(name).toLowerCase();
    if (!e) continue;
    if (!ext.has(e)) ext.set(e, { n: 0, first: file });
    ext.get(e).n++;
  }
  return { base, list, npm, python: pythonDeps(base, names), prose, ext, counted };
}

/** → { at: the evidence path, agent } for a matcher that holds, else null. */
function match(seen, type, pattern) {
  if (type === "file" || type === "dir") {
    const cut = pattern.lastIndexOf("/");
    const [sub, leaf] = [pattern.slice(0, Math.max(cut, 0)), pattern.slice(cut + 1)];
    const re = globRe(leaf);
    const hit = seen.list(sub).find((e) => (type === "dir" ? e.isDirectory() : e.isFile()) && re.test(e.name));
    return hit ? { at: sub ? `${sub}/${hit.name}` : hit.name, agent: pattern.startsWith(".claude/") } : null;
  }
  if (type === "dep") {
    const re = globRe(pattern);
    // A scoped name holds one "/", which the pattern has to name.
    return [...seen.npm].some((d) => re.test(d)) ? { at: "package.json" } : null;
  }
  if (type === "pydep") {
    const re = globRe(pattern);
    const hit = [...seen.python].find(([name]) => re.test(name));
    return hit ? { at: hit[1] } : null;
  }
  if (type === "ext") {
    // A stray file or two among many is not what the project is.
    const hit = pattern.split("|").map((e) => seen.ext.get(e)).find((x) => x && (x.n >= 3 || x.n / seen.counted >= 0.1));
    return hit ? { at: hit.first } : null;
  }
  if (type === "text") {
    const words = pattern.split("|").map((w) => w.replace(/[.*+?^${}()[\]\\]/g, "\\$&")).join("|");
    const re = new RegExp(`(?<![A-Za-z0-9])(?:${words})(?![A-Za-z0-9])`, "i");
    // The project's own words before the agent setup's, which count for less.
    const hit = seen.prose.find((p) => !p.agent && re.test(p.text)) ?? seen.prose.find((p) => re.test(p.text));
    return hit ? { at: hit.file, agent: hit.agent } : null;
  }
  return null;
}

/** The tags one folder earns, as Map<"axis:tag", { axis, tag, score, confirmed, evidence }>. */
function tagsOf(seen, rules, vocab) {
  const scored = new Map();
  const slot = (axis, tag) => {
    const id = `${axis}:${tag}`;
    if (!scored.has(id)) scored.set(id, { axis, tag, score: 0, confirmed: false, evidence: new Set() });
    return scored.get(id);
  };
  for (const rule of rules) {
    for (const [type, pattern, weight] of rule.any) {
      const hit = match(seen, type, pattern);
      if (!hit) continue;
      const t = slot(rule.axis, rule.tag);
      t.score = Math.min(1, t.score + (hit.agent ? Math.min(weight, AGENT_WEIGHT) : weight));
      t.confirmed ||= rule.axis === "stack" || weight > SOFT_WEIGHT;
      t.evidence.add(hit.at);
    }
  }
  const found = new Map([...scored].filter(([, t]) => atLeast(t.score, COUNTS_AT)));

  // `implies` and `excludes` name a tag on every axis that has it ("web" is a stack and a field).
  const linked = (key, tag) => rules.filter((r) => r.tag === tag).flatMap((r) => r[key] ?? []);
  const queue = [...found.values()];
  while (queue.length) {
    const from = queue.shift();
    for (const tag of linked("implies", from.tag)) {
      for (const axis of ["stack", "field"]) {
        if (!vocab[axis]?.includes(tag)) continue;
        const had = found.get(`${axis}:${tag}`);
        const confirmed = from.axis === "stack" || from.confirmed;
        if (had && had.score >= from.score && (had.confirmed || !confirmed)) continue;
        const next = { axis, tag, score: Math.max(had?.score ?? 0, from.score), confirmed: confirmed || Boolean(had?.confirmed), evidence: new Set([...(had?.evidence ?? []), ...from.evidence]) };
        found.set(`${axis}:${tag}`, next);
        queue.push(next);
      }
    }
  }
  for (const t of [...found.values()]) for (const tag of linked("excludes", t.tag)) for (const axis of ["stack", "field"]) found.delete(`${axis}:${tag}`);
  return found;
}

/** A home or filesystem root is not a project, and walking one would be slow. */
function tooBroad(dir) {
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return p;
    }
  };
  return path.parse(dir).root === dir || real(dir) === real(os.homedir());
}

const isDir = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

/**
 * One look at the tree, no cache: { stack: [{tag, score, evidence}], field: [{tag, score, confirmed}],
 * monorepo, host }. A workspace's tags count when that folder earns them; a tag's score is then
 * weighted by each such folder's share of the files.
 */
export function scanProject(cwd, data = loadDetectData()) {
  const empty = { stack: [], field: [], monorepo: false, host: [] };
  try {
    const dir = path.resolve(cwd);
    if (!isDir(dir) || tooBroad(dir)) return empty;
    const files = listFiles(dir, { max: 5000, maxDepth: 8 });
    const workspaces = workspacesOf(dir);
    // Longest first, so a workspace inside another keeps its own files.
    const places = [...workspaces].sort((a, b) => b.length - a.length).map((rel) => ({ rel, files: [] }));
    const root = { rel: "", files: [] };
    for (const file of files) {
      const place = places.find((p) => file.startsWith(`${p.rel}/`)) ?? root;
      place.files.push(place.rel ? file.slice(place.rel.length + 1) : file);
    }

    const sums = new Map();
    for (const place of [root, ...places]) {
      const share = Math.max(place.files.length / (files.length || 1), 0.01);
      for (const [id, t] of tagsOf(lookAt(path.join(dir, place.rel), place.files), data.rules, data.vocab)) {
        const sum = sums.get(id) ?? sums.set(id, { axis: t.axis, tag: t.tag, weight: 0, total: 0, confirmed: false, evidence: new Set() }).get(id);
        sum.weight += share;
        sum.total += share * t.score;
        sum.confirmed ||= t.confirmed;
        for (const at of t.evidence) sum.evidence.add(place.rel ? `${place.rel}/${at}` : at);
      }
    }
    const all = [...sums.values()].map((s) => ({ ...s, score: round(s.total / s.weight) })).sort((a, b) => b.score - a.score || (a.tag < b.tag ? -1 : 1));
    const host = Object.entries(HOSTS)
      .filter(([id, h]) => h.live && (fs.existsSync(path.join(dir, h.instructions)) || (id === "claude-code" && isDir(path.join(dir, ".claude")))))
      .map(([id]) => id);
    return {
      stack: all.filter((t) => t.axis === "stack").map((t) => ({ tag: t.tag, score: t.score, evidence: [...t.evidence].sort().slice(0, 5) })),
      field: all.filter((t) => t.axis === "field").map((t) => ({ tag: t.tag, score: t.score, confirmed: t.confirmed })),
      monorepo: workspaces.length > 0,
      host,
    };
  } catch {
    return empty;
  }
}

/** The facts for a project: from the cache while its fingerprint holds, else a fresh look. */
export function detect(cwd, { env = process.env, dataDir, now = new Date() } = {}) {
  const data = loadDetectData(dataDir);
  const dir = path.resolve(cwd);
  const usable = isDir(dir) && !tooBroad(dir);
  const fp = usable ? fingerprint(dir, data) : null;
  // Looked up, never registered: taking the registry's lock can start a process. A project ad does not
  // know yet is looked at afresh each time.
  const key = usable ? projectKeyFor(dir, { env }) : null;
  const cached = key && readCache(key, { env });
  if (cached && cached.fp === fp) return cached;
  const facts = fitFacts({ format: CACHE_FORMAT, fp, at: now.toISOString(), ...scanProject(dir, data) });
  if (key) writeCache(key, facts, { env });
  return facts;
}
