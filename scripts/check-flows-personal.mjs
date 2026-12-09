#!/usr/bin/env node
// Personal-content lint for the flows sources (plan 12, M-D10): nothing personal ships.
//
//   node scripts/check-flows-personal.mjs [--root <dir>] [--json]
//   npm run check:flows-personal
//
// Scans every .md, .json and .js file under flows/ (or --root) for:
//   1. generic personal patterns: machine and home paths, drive letters, personal metadata
//      fields (`author:`, `origin:` in a front matter block, an `author` key in JSON),
//      third-person wording about a person ("he says", "his voice", "the owner"), text in
//      another script, a Hinglish trigger phrase, a real address or login, an email;
//   2. reserved names: an item may not take the name of a host built-in command, a memory
//      verb or a memory typed command, so a bare /<name> never goes somewhere else;
//   3. private terms, from an untracked file named by AD_PRIVATE_DENYLIST (one term per line,
//      `#` comments). Unset: the generic checks only. Set but unreadable: an error, never a
//      silent "clean". The terms are never listed in this repository: the list itself would
//      leak them.
//
// Exit 1 on any finding. The functions are exported for test/flows-personal-lint.test.mjs.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const FLOWS_DIR = path.join(REPO_ROOT, "flows");
export const SCANNED = Object.freeze([".md", ".json", ".js"]);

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

/** Front matter lines that carry personal metadata. */
const FRONT_FIELD = /^(?:author|origin|owner|created[_-]?by)\s*:/i;

/**
 * Names no flows item may take: a bare `/<name>` would go to the host or to the memory plugin.
 * Host built-ins and bundled skills (the plan's list first), then the memory plugin's own names.
 */
export const RESERVED_HOST = Object.freeze([
  "loop", "review", "plan", "debug", "status", "verify", "ship", "init", "goal", "compact", "context", "clear", "memory",
  "run", "batch", "simplify", "code-review", "schedule", "security-review", "steward", "update-config", "keybindings-help",
  "claude-api", "workflow-authoring", "plugin-authoring", "fewer-permission-prompts",
  "help", "model", "config", "cost", "usage", "resume", "rewind", "login", "logout", "doctor", "export", "mcp", "permissions",
  "hooks", "agents", "skills", "plugin", "plugins", "bug", "vim", "theme", "add-dir", "release-notes", "pr-comments",
  "output-style", "todos", "recap", "session", "sessions", "fast", "effort", "login", "terminal-setup", "statusline",
]);
export const RESERVED_MEMORY = Object.freeze([
  "remember", "recall", "report", "forget", "restore", "mode", "verify-run", "verify-report", "verify-plan", "verify-trust", "verify-change",
  "install", "setup", "accept", "repair", "uninstall", "learnings", "rules", "safety", "view", "mistakes",
]);
export const RESERVED = Object.freeze([...new Set([...RESERVED_HOST, ...RESERVED_MEMORY])].sort());
/**
 * Names the flows plugin's own core items may keep, because they are only ever typed under the
 * plugin's own prefix (`/flow:plan`), never bare (11-LIBRARY-MAP 2.9). New library items get no such pass.
 */
export const NAMESPACED_OK = Object.freeze(["plan"]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The private terms from the file named by AD_PRIVATE_DENYLIST. Unset: []. Set but unreadable: throws. */
export function loadPrivateDenylist(file = process.env.AD_PRIVATE_DENYLIST) {
  if (!file) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
}

/** Findings for one file's text: [{ file, line, rule, message, text }]. */
export function scanText(file, text, privateTerms = []) {
  const out = [];
  const rules = [...GENERIC_RULES, ...privateTerms.map((t) => [`private-term`, new RegExp(`(?<![\\w-])${esc(t)}(?![\\w-])`, "i"), "a private term from the local denylist"])];
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  let inFront = file.endsWith(".md") && lines[0] === "---";
  lines.forEach((line, i) => {
    if (inFront && i > 0 && line === "---") inFront = false;
    else if (inFront && i > 0 && FRONT_FIELD.test(line)) out.push({ file, line: i + 1, rule: "personal-field", message: "a personal metadata field in front matter (provenance lives in pack.json)", text: line.trim().slice(0, 120) });
    if (file.endsWith(".json") && /"author"\s*:/.test(line)) out.push({ file, line: i + 1, rule: "personal-field", message: "an author field", text: line.trim().slice(0, 120) });
    for (const [rule, re, message] of rules) if (re.test(line)) out.push({ file, line: i + 1, rule, message, text: line.trim().slice(0, 120) });
  });
  return out;
}

/** Every scanned file under root, as repo-style relative paths. */
export function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (SCANNED.includes(path.extname(e.name))) out.push(p);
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
  const root = rootAt >= 0 ? path.resolve(argv[rootAt + 1]) : FLOWS_DIR;
  const terms = loadPrivateDenylist();
  const findings = scanTree(root, { privateTerms: terms });
  if (argv.includes("--json")) console.log(JSON.stringify({ root, privateTerms: terms.length, findings }, null, 2));
  else {
    console.log(`flows personal-content lint: ${listFiles(root).length} files; ${terms.length ? `${terms.length} private terms` : "generic patterns only (AD_PRIVATE_DENYLIST unset)"}`);
    for (const f of findings) console.log(`  ${f.file}${f.line ? `:${f.line}` : ""} [${f.rule}] ${f.message}${f.text ? `: ${f.text}` : ""}`);
    console.log(findings.length ? `${findings.length} finding(s)` : "clean");
  }
  return findings.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`flows personal-content lint: ${e.message}`);
    process.exitCode = 2;
  }
}
