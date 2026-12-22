#!/usr/bin/env node
// Personal-content lint for the flows and catalog sources: nothing personal ships.
//
//   node scripts/check-flows-personal.mjs [--root <dir>] [--json]
//   npm run check:flows-personal
//
// Scans every text file (SCANNED) under flows/, catalog/ and evals/catalog/ (or --root) for:
//   1. generic personal patterns: machine and home paths, drive letters, personal metadata
//      fields (`author:`, `origin:` in a front matter block, an `author` key in JSON),
//      third-person wording about a person ("he says", "his voice", "the owner"), text in
//      another script, a Hinglish trigger phrase, a real address or login, an email;
//   2. reserved names: an item may not take the name of a host built-in command, a memory
//      verb or a memory typed command, so a bare /<name> never goes somewhere else, nor the
//      `catalog-` prefix, which belongs to the catalog's own plugin skills;
//   3. private terms, from an untracked file named by AD_PRIVATE_DENYLIST (one term per line,
//      `#` comments). A term also hits inside a hyphen, underscore or camelCase joined name. Unset: the generic checks only. Set but unreadable: an error, never a
//      silent "clean". The terms are never listed in this repository: the list itself would
//      leak them.
//
// Exit 1 on any finding. The functions are exported for test/flows-personal-lint.test.mjs.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RESERVED, RESERVED_HOST, RESERVED_MEMORY, RESERVED_PREFIX } from "../src/catalog/build/reserved.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const FLOWS_DIR = path.join(REPO_ROOT, "flows");
/** What is read without --root. A folder that does not exist yet holds nothing. */
export const SCAN_ROOTS = Object.freeze([FLOWS_DIR, path.join(REPO_ROOT, "catalog"), path.join(REPO_ROOT, "evals", "catalog")]);
export const SCANNED = Object.freeze([".md", ".json", ".js", ".jsonl", ".tsv", ".txt"]);
/** Folders that are not read, as [path ending, why]. */
export const EXCLUDED = Object.freeze([["catalog/licenses", "third-party licence texts are kept word for word and name their own authors"]]);

/** Generic personal patterns: [rule, regex, why]. No private names here (see the file header). */
export const GENERIC_RULES = Object.freeze([
  ["third-person", /\b(?:he|his|him|himself|she|her|hers|herself)\b|\bthe (?:owner|maintainer|author)\b/i, "third-person wording about a person: write to \"you\" or \"the user\""],
  ["he-says", /\bHe says\b|\bhe usually\b|\bhis voice\b/i, "a quoted-prompt column or voice note about a person"],
  ["drive-path", /\b[A-Za-z]:[\\/](?!\/)(?!Users[\\/](?:\.\.\.|<|\*|\{))(?!dir\/\.\.\.)/, "a drive path"],
  ["mnt-path", /\/mnt\/[a-z](?:\/|\b)/, "a mounted-drive path"],
  ["home-path", /(?:\/home\/(?!\.\.\.)[\w.-]+|\/Users\/(?!\.\.\.)[\w.-]+|\b[A-Za-z]:[\\/]Users\b(?![\\/](?:\.\.\.|<|\*|\{)))/, "a path in a user's home"],
  ["tilde-path", /~\/\.(?!(?:ssh|gitconfig|gitignore|npmrc|bashrc|zshrc|profile|config|cache|local)\b)[A-Za-z][\w-]*/, "a path inside a home folder (an agent or tool home is the user's own)"],
  ["devanagari", /[ऀ-ॿ]/, "text in another script"],
  ["hinglish", /\b(?:karo|kardo|karna|karke|nahi|nahin|kya|bhai|yaar|dikhao|dekho|batao|bhejo|chalo|abhi|isko|usko|mujhe|wala|wali|hoga|raha|rahi|theek|aap|kar do|kar de|karenge|chahiye|matlab|samajh|ruko)\b/i, "a Hinglish trigger phrase"],
  ["ip-or-login", /\b(?!(?:192\.0\.2|198\.51\.100|203\.0\.113)\.)(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:ssh|scp)\s+[\w.-]+@(?!example\.|(?:192\.0\.2|198\.51\.100|203\.0\.113)\.)[\w.-]+/i, "a real address or login (examples use 192.0.2.x, 198.51.100.x or 203.0.113.x)"],
  ["email", /[\w.+-]+@(?!example\.)[\w-]+\.[a-z]{2,}/i, "an email address"],
]);

/** Front matter lines that carry personal metadata, also nested under `metadata:` with its prefixes. */
const FRONT_FIELD = /^\s*(?:(?:catalog|evolve)[-_])?(?:author|origin|owner|created[_-]?by)\s*:/i;

export { RESERVED, RESERVED_HOST, RESERVED_MEMORY };
/**
 * Names the flows plugin's own core items may keep, because they are only ever typed under the
 * plugin's own prefix (`/flow:plan`), never bare (11-LIBRARY-MAP 2.9). New library items get no such pass.
 */
export const NAMESPACED_OK = Object.freeze(["plan"]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The words of a camel case name apart, so that it does not hide a term. */
const loose = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
// Only letters and digits make a word longer: a term beside "-" or "_" is still that term.
const word = (term) => new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, "i");
/** What may stand between the words of one name, or nothing at all. */
const JOINS = "[\\s._/-]*";

function privateRule(term) {
  const written = word(term);
  const parts = loose(term).split(/[\s._/-]+/).filter(Boolean);
  const whole = parts.join("");
  // Short words glued together are everyday words ("go to", "goto"), so the glued forms need 6 characters.
  // A shorter name still hits with a separator between its words.
  const long = whole.length >= 6;
  const between = long ? JOINS : JOINS.replace(/\*$/, "+");
  const spelled = parts.length > 1 ? new RegExp(`(?<![A-Za-z0-9])${parts.map(esc).join(between)}(?:e?s)?(?![A-Za-z0-9])`, "i") : word(loose(term));
  // The other way round: the term is one word and the text splits it with "-", "_", "." or "/".
  const glued = long ? word(whole) : null;
  const hit = (line) => written.test(line) || spelled.test(line) || spelled.test(loose(line)) || !!glued?.test(line.replace(/(?<=[A-Za-z0-9])[-_./](?=[A-Za-z0-9])/g, ""));
  return ["private-term", hit, "a private term from the local denylist"];
}

/** The private terms from the file named by AD_PRIVATE_DENYLIST. Unset: []. Set but unreadable: throws. */
export function loadPrivateDenylist(file = process.env.AD_PRIVATE_DENYLIST) {
  if (!file) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
}

/** Findings for one file's text: [{ file, line, rule, message, text }]. */
export function scanText(file, text, privateTerms = []) {
  const out = [];
  const rules = [...GENERIC_RULES.map(([rule, re, message]) => [rule, (line) => re.test(line), message]), ...privateTerms.map(privateRule)];
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  let inFront = file.endsWith(".md") && lines[0] === "---";
  lines.forEach((line, i) => {
    if (inFront && i > 0 && line === "---") inFront = false;
    else if (inFront && i > 0 && FRONT_FIELD.test(line)) out.push({ file, line: i + 1, rule: "personal-field", message: "a personal metadata field in front matter (provenance lives in pack.json)", text: line.trim().slice(0, 120) });
    if (/\.jsonl?$/.test(file) && /"author"\s*:/.test(line)) out.push({ file, line: i + 1, rule: "personal-field", message: "an author field", text: line.trim().slice(0, 120) });
    for (const [rule, hits, message] of rules) if (hits(line)) out.push({ file, line: i + 1, rule, message, text: line.trim().slice(0, 120) });
  });
  return out;
}

/** Every scanned file under root, as repo-style relative paths. */
export function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!EXCLUDED.some(([end]) => p.split(path.sep).join("/").endsWith(`/${end}`))) walk(p);
      } else if (SCANNED.includes(path.extname(e.name))) out.push(p);
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out;
}

/**
 * The names the tree gives to commands: preset, block, pack item and skill file names, pack names,
 * and each item's `name:` front matter. Workflow scripts (`*-run.js`) and roles are not commands.
 */
export function itemNames(root) {
  const names = [];
  const rel = (f) => path.relative(root, f).split(path.sep).join("/");
  for (const f of listFiles(root)) {
    const r = rel(f);
    const m = /^(?:presets|blocks)\/([^/]+)\.md$/.exec(r) ?? /^packs\/([^/]+)\/(?:presets|workflows|skills)\/([^/]+)\.md$/.exec(r);
    if (m) {
      const id = m[2] ?? m[1];
      names.push({ file: r, name: id, core: !r.startsWith("packs/") });
      const fm = /^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n"));
      const n = fm && /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(fm[1]);
      if (n && n[1] !== id) names.push({ file: r, name: n[1], core: !r.startsWith("packs/") });
    }
    const p = /^packs\/([^/]+)\/pack\.json$/.exec(r);
    if (p) names.push({ file: r, name: p[1], core: false });
  }
  return names;
}

export function reservedNameHits(root) {
  const out = [];
  for (const { file, name, core } of itemNames(root)) {
    if (core && NAMESPACED_OK.includes(name)) continue;
    if (RESERVED.includes(name)) out.push({ file, rule: "reserved-name", message: `${name} is a host built-in or a memory name: a bare /${name} would go there`, text: name });
    if (name.startsWith(RESERVED_PREFIX)) out.push({ file, rule: "reserved-name", message: `${RESERVED_PREFIX}* is kept for the catalog's own plugin skills`, text: name });
  }
  return out;
}

/** All findings for a tree: generic and private-term patterns in every file, plus reserved names. */
export function scanTree(root, { privateTerms = [] } = {}) {
  const out = [];
  for (const f of listFiles(root)) out.push(...scanText(path.relative(root, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8"), privateTerms));
  out.push(...reservedNameHits(root));
  return out;
}

function main(argv) {
  const rootAt = argv.indexOf("--root");
  const roots = rootAt >= 0 ? [path.resolve(argv[rootAt + 1])] : SCAN_ROOTS;
  const terms = loadPrivateDenylist();
  // With several roots a finding says which one it is in.
  const findings = roots.flatMap((root) => {
    const at = roots.length > 1 ? `${path.relative(REPO_ROOT, root).split(path.sep).join("/")}/` : "";
    return scanTree(root, { privateTerms: terms }).map((f) => ({ ...f, file: at + f.file }));
  });
  if (argv.includes("--json")) console.log(JSON.stringify({ roots, privateTerms: terms.length, findings }, null, 2));
  else {
    console.log(`personal-content lint: ${roots.reduce((n, root) => n + listFiles(root).length, 0)} files; ${terms.length ? `${terms.length} private terms` : "generic patterns only (AD_PRIVATE_DENYLIST unset)"}`);
    for (const f of findings) console.log(`  ${f.file}${f.line ? `:${f.line}` : ""} [${f.rule}] ${f.message}${f.text ? `: ${f.text}` : ""}`);
    console.log(findings.length ? `${findings.length} finding(s)` : "clean");
  }
  return findings.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`personal-content lint: ${e.message}`);
    process.exitCode = 2;
  }
}
