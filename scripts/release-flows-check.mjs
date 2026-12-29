#!/usr/bin/env node
// The release check for flows: "flows complete". Flows ships in the same release as memory, as a second plugin
// and in the npm package (the `flows` CLI verbs, Codex setup). After a release build
// this reads every artifact it left in out/ (the unpacked trees, the npm tarball, every zip)
// and fails on two kinds of problem.
//
// A leak, flows pieces where they do not belong:
//   - in the legacy (shell-form) marketplace, which serves Claude Code before 2.1.314, where
//     the flow plugin's exec-form hooks would break
//   - in the agent-plugin, cursor, gemini or registry trees: flows is Claude Code's plugin
//     and the npm package's CLI, nothing else
//   - the pack plugins (plugins/flow-<name>/) and the packs' source folder (flows/packs/):
//     the packs are a separate opt-in build (`--target flows-packs`), never part of this release
//   - the <flows> plugin's own files (plugins/flow/, workflows/<preset>-run.js, scripts/flows-*,
//     server/flows.mjs) inside the npm package or the memory plugin's tree
//
// An incomplete set, flows pieces missing where they must be:
//   - the npm package: the flows source (dist/src/flows/) and the `flows` CLI verb
//   - the claude-code and product-repo marketplaces (folders and zips): plugins/flow with its
//     manifest (name, a version equal to the release, the dependency on memory), hooks, server
//     entry, scripts/ commands, agents, skills and workflows, and a marketplace entry that agrees
//     with the manifest (the same version and the same dependency range)
//   node scripts/release-flows-check.mjs --out <release build out/> [--version <v>]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, inflateRawSync } from "node:zlib";
import { PRODUCT } from "../src/product.mjs";
import { unpack } from "../src/catalog/runtime/packed.mjs";

const MAX_TEXT = 64 * 1024 * 1024;
const MEMORY = PRODUCT.package;

/**
 * The memory versions the flow plugin accepts: the release line up to the next major.
 * The same formula as scripts/build-host-packages.mjs; a test pins that they agree.
 */
export const dependencyRange = (version) => {
  const [major, minor] = String(version).split(/[.-]/).map(Number);
  return `>=${major}.${minor}.0-0 <${major + 1}`;
};

// What a flows file looks like, by path and by text. Where each may sit is decided below.
const PATH_RULES = [
  [/(?:^|\/)src\/flows(?:\/|$)/, "the flows source folder", "source"],
  [/(?:^|\/)server\/flows\.mjs$/, "the flows server entry", "plugin"],
  [/(?:^|\/)scripts\/flows-(?:apply|pointer-check)$/, "a flows script", "plugin"],
  [/(?:^|\/)plugins\/flow\/bin(?:\/|$)/, "a bin/ folder in the flow plugin (claude.ai refuses it)", "plugin"],
  [/(?:^|\/)workflows\/(?:build|iterate|critique|parallel|fix|project)-run\.js$/, "a flows workflow script", "plugin"],
  [/(?:^|\/)plugins\/flow(?:\/|$)/, "the flows plugin", "plugin"],
  [/(?:^|\/)plugins\/flow-[a-z]+(?:\/|$)/, "a flows pack plugin", "pack"],
  [/(?:^|\/)flows\/packs(?:\/|$)/, "the flows packs' source folder", "pack"],
];
const TEXT_RULES = [
  [/\b(?:command|cmd|verb)\s*===\s*["'`]flows["'`]/, "a flows CLI verb", "shared"],
  [/\bcase\s+["'`]flows["'`]\s*:/, "a flows CLI verb", "shared"],
  [/(?<![\w./-])flows-(?:apply|pointer-check|state)\b/, "a flows command", "shared"],
  [/(?<![\w-])refs\/flows\/|(?<![\w-])flows\/runs\b|\.flows-meta\b/, "a flows undo or run-state path", "shared"],
  [/flows\.mjs["']?\s*,\s*["'](?:guard|post)["']|flows\.mjs"?\s+(?:guard|post)\b/, "the flows run guard hook", "plugin"],
  // The memory installer's shared files learn flows' skill marker and ledger kinds.
  [/\.flows-skill\.json\b/, "the flows skill marker", "shared"],
  [/["'`](?:agent-file|allow-rule)["'`]/, "a flows ledger kind", "shared"],
];

/** → [{where, why, kind}] for one artifact entry (its path, and its text when it has one). kind: source | plugin | pack | shared. */
export function flowsHits(where, text) {
  const name = where.replaceAll("\\", "/").replace("!", "/");
  const hits = PATH_RULES.filter(([re]) => re.test(name)).map(([, why, kind]) => ({ where, why, kind }));
  if (text) for (const [re, why, kind] of TEXT_RULES) if (re.test(text)) hits.push({ where, why, kind });
  return hits;
}

const parts = (v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(String(v).trim());
  if (!m) throw new Error(`not a version: ${JSON.stringify(v)}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? ""];
};

// --- readers: gzip'd tar (npm pack) and zip (stored or deflated), no dependency ---

const cstr = (buf, start, len) => {
  const s = buf.subarray(start, start + len);
  const z = s.indexOf(0);
  return (z < 0 ? s : s.subarray(0, z)).toString("utf8");
};

/** → [{name, data}] for the regular files of a .tgz. */
export function readTgz(buffer) {
  const tar = gunzipSync(buffer);
  const out = [];
  let next = null; // a long name from a pax "x" or GNU "L" header, for the next entry
  for (let off = 0; off + 512 <= tar.length; ) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const size = parseInt(cstr(h, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(h[156] || 48);
    const body = tar.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") {
      const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"));
      if (m) next = m[1];
      continue;
    }
    if (type === "L") {
      next = cstr(body, 0, body.length);
      continue;
    }
    if (type === "g") continue;
    const prefix = cstr(h, 345, 155);
    const name = next ?? (prefix ? `${prefix}/${cstr(h, 0, 100)}` : cstr(h, 0, 100));
    next = null;
    if (type === "0" || type === "7") out.push({ name, data: Buffer.from(body) });
    else out.push({ name, data: null });
  }
  return out;
}

/** → [{name, data}] for the entries of a .zip (no zip64). */
export function readZip(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("not a zip (no end of central directory)");
  const count = buffer.readUInt16LE(end + 10);
  let p = buffer.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error("a broken zip central directory");
    const method = buffer.readUInt16LE(p + 10);
    const csize = buffer.readUInt32LE(p + 20);
    const nlen = buffer.readUInt16LE(p + 28);
    const xlen = buffer.readUInt16LE(p + 30);
    const clen = buffer.readUInt16LE(p + 32);
    const local = buffer.readUInt32LE(p + 42);
    const name = buffer.subarray(p + 46, p + 46 + nlen).toString("utf8");
    p += 46 + nlen + xlen + clen;
    if (csize === 0xffffffff || local === 0xffffffff) throw new Error(`zip64 isn't read here: ${name}`);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + csize);
    const data = name.endsWith("/") ? null : method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
    if (data === null && !name.endsWith("/")) throw new Error(`zip method ${method} isn't read here: ${name}`);
    out.push({ name, data });
  }
  return out;
}


const textOf = (data) => (data && data.length <= MAX_TEXT && !data.subarray(0, 8192).includes(0) ? data.toString("utf8") : "");

/** The text of an artifact's entry. The catalog's packed files are read through; one that does not unpack is the catalog check's to refuse. */
export function entryText(name, data) {
  if (!data || !/(^|\/)catalog\/.*\.gz$/.test(name)) return textOf(data);
  try {
    return textOf(unpack(data));
  } catch {
    return "";
  }
}

/** Every file under dir as [relative path, absolute path]. */
function walk(dir, rel = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, r));
    else if (e.isFile()) out.push([r, path.join(dir, r)]);
  }
  return out;
}

/** Where an artifact entry sits: npm | claude | legacy | other-host | other. */
export function zoneOf(where) {
  const w = where.replaceAll("\\", "/");
  const [file, inner] = w.split("!");
  const base = file.split("/").pop();
  if (/^hosts-legacy\//.test(file) || (/\.zip$/.test(file) && /marketplace-legacy-/.test(base))) return "legacy";
  if (/^npm\//.test(file) || /\.tgz$/.test(file)) return "npm";
  if (/^hosts\/(?:claude-code|product-repo)\//.test(file) || (/\.zip$/.test(file) && /-(?:claude-code-marketplace|product-repo)-\d/.test(base))) return "claude";
  if (/^hosts\/(?:agent-plugin|cursor|gemini|registry)\//.test(file) || /\.zip$/.test(file) || base === "server.json") return "other-host";
  void inner;
  return "other";
}

/** Is this flows hit where it is allowed to be? */
function allowed(h) {
  if (h.kind === "shared") return true; // memory's own code learned flows' entries and kinds
  if (h.kind === "pack") return false;
  const zone = zoneOf(h.where);
  const w = h.where.replaceAll("\\", "/").replace("!", "/");
  if (zone === "npm") return !/(?:^|\/)plugins\/flow(?:\/|$)/.test(w) && !/(?:^|\/)(?:workflows\/[\w-]+-run\.js|scripts\/flows-[\w-]+|server\/flows\.mjs)$/.test(w);
  if (zone === "claude") return /(?:^|\/)plugins\/flow\//.test(w);
  return false;
}

const FLOW_FILES = [
  ".claude-plugin/plugin.json",
  "hooks/hooks.json",
  "server/flows.mjs",
  "scripts/flows-apply",
  "scripts/flows-pointer-check",
  "README.md",
  "LICENSE",
];
const FLOW_DIRS = ["skills/", "agents/", "workflows/"];

const asJson = (data) => {
  try {
    return JSON.parse(data.toString("utf8"));
  } catch {
    return null;
  }
};

/** What one marketplace tree (folder or zip) must hold for flows to be complete. → [message] */
function incompleteTree(label, files, version) {
  const problems = [];
  const mk = [...files.keys()].find((p) => /(?:^|\/)\.claude-plugin\/marketplace\.json$/.test(p));
  if (!mk) return [`${label}: no .claude-plugin/marketplace.json`];
  const prefix = mk.slice(0, -".claude-plugin/marketplace.json".length);
  const entry = asJson(files.get(mk))?.plugins?.find((p) => p.name === "flow");
  const want = dependencyRange(version);
  const depOk = (deps) => Array.isArray(deps) && deps.some((d) => d?.name === MEMORY && d?.version === want);
  if (!entry) problems.push(`${label}: the marketplace has no flow plugin entry`);
  else {
    if (entry.version !== version) problems.push(`${label}: the marketplace's flow entry is ${entry.version}, the release ${version}`);
    if (!depOk(entry.dependencies)) problems.push(`${label}: the marketplace's flow entry must depend on ${MEMORY} ${want}`);
  }
  const root = `${prefix}plugins/flow/`;
  for (const f of FLOW_FILES) if (!files.has(root + f)) problems.push(`${label}: plugins/flow/${f} is missing`);
  if ([...files.keys()].some((p) => p.startsWith(`${root}bin/`))) problems.push(`${label}: plugins/flow/bin/ exists; claude.ai refuses a plugin with a bin/ folder (the scripts live in scripts/)`);
  for (const d of FLOW_DIRS) if (![...files.keys()].some((p) => p.startsWith(root + d))) problems.push(`${label}: plugins/flow/${d} is empty or missing`);
  const pj = files.has(`${root}.claude-plugin/plugin.json`) ? asJson(files.get(`${root}.claude-plugin/plugin.json`)) : null;
  if (pj) {
    if (pj.name !== "flow") problems.push(`${label}: the flow manifest is named ${pj.name}`);
    if (pj.version !== version) problems.push(`${label}: the flow manifest is ${pj.version}, the release ${version}`);
    if (!depOk(pj.dependencies)) problems.push(`${label}: the flow manifest must depend on ${MEMORY} ${want}`);
  }
  return problems;
}

/**
 * → { ok, version, scanned, hits, incomplete } for a release build's out/ folder.
 * hits: flows pieces where they do not belong; incomplete: flows pieces that are missing.
 */
export function checkRelease({ out, version }) {
  if (!out || !fs.existsSync(out)) throw new Error(`--out ${out ?? "(missing)"}: no release build there`);
  const v = version ?? JSON.parse(fs.readFileSync(path.join(out, "npm", "package.json"), "utf8")).version;
  parts(v);
  const hits = [];
  const incomplete = [];
  let scanned = 0;
  const trees = { claude: new Map(), npm: new Map() }; // label -> Map(path -> data)
  const tree = (kind, label) => (trees[kind].has(label) ? trees[kind].get(label) : trees[kind].set(label, new Map()).get(label));
  const record = (rel, data, inner) => {
    const zone = zoneOf(inner === undefined ? rel : `${rel}!${inner}`);
    if (zone === "claude") {
      if (inner === undefined) {
        const m = /^hosts\/(claude-code|product-repo)\/(.*)$/.exec(rel);
        if (m) tree("claude", `hosts/${m[1]}`).set(m[2], data);
      } else tree("claude", rel).set(inner, data);
    } else if (zone === "npm") {
      if (inner === undefined) {
        const m = /^npm\/(.*)$/.exec(rel);
        if (m) tree("npm", "npm").set(m[1], data);
      } else tree("npm", rel).set(inner.replace(/^package\//, ""), data);
    }
  };
  for (const [rel, abs] of walk(out)) {
    scanned++;
    const data = fs.readFileSync(abs);
    hits.push(...flowsHits(rel, textOf(data)));
    record(rel, data);
    const inner = rel.endsWith(".tgz") ? readTgz(data) : rel.endsWith(".zip") ? readZip(data) : [];
    for (const e of inner) {
      scanned++;
      hits.push(...flowsHits(`${rel}!${e.name}`, entryText(e.name, e.data)));
      if (e.data) record(rel, e.data, e.name);
    }
  }
  const leaks = hits.filter((h) => !allowed(h));
  for (const kind of ["claude", "npm"]) if (trees[kind].size === 0) incomplete.push(`no ${kind === "claude" ? "claude-code or product-repo marketplace" : "npm package"} in the build`);
  for (const [label, files] of trees.claude) incomplete.push(...incompleteTree(label, files, v));
  for (const [label, files] of trees.npm) {
    const names = [...files.keys()];
    if (!names.some((p) => /(?:^|\/)src\/flows\/cli\.mjs$/.test(p))) incomplete.push(`${label}: the flows source (src/flows/cli.mjs) is missing`);
    const verb = [...files].some(([p, d]) => /\.mjs$/.test(p) && TEXT_RULES.slice(0, 2).some(([re]) => re.test(textOf(d))));
    if (!verb) incomplete.push(`${label}: the flows CLI verb is missing`);
  }
  return { ok: leaks.length === 0 && incomplete.length === 0, version: v, scanned, hits: leaks, incomplete };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
  try {
    const r = checkRelease({ out: arg("--out"), version: arg("--version") });
    if (r.ok) console.log(`flows check: ${r.version}: flows is complete and in place across ${r.scanned} files`);
    else {
      for (const h of r.hits) console.error(`::error::flows where it does not belong (${r.version}): ${h.why} in ${h.where}`);
      for (const m of r.incomplete) console.error(`::error::flows incomplete (${r.version}): ${m}`);
      process.exit(1);
    }
  } catch (e) {
    console.error(`::error::flows check: ${e.message}`);
    process.exit(1);
  }
}
