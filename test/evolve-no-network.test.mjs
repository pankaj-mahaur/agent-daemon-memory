// packs-2 E1L / plan 5.9: the local research touches no network and no model. The import graph from every module the evolve pack registers
// (its index, the brief block, the wrap-up checks, the hooks) reaches no network, TLS, DNS or model module, and the evolve files hold no
// fetch, socket, URL-opening or child-process call. Web research (E4) is the agent's own fetch, on request; the plugin's code only judges the sources a proposal names, and fetches nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVOLVE = path.join(REPO, "src", "packs", "evolve");

/** Every project file reachable from `entry` by a relative import (static or dynamic). */
function graph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const src = fs.readFileSync(entry, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g)) {
    const f = path.resolve(path.dirname(entry), m[1]);
    if (fs.existsSync(f)) graph(f, seen);
  }
  return seen;
}

const NET = /(?:node:(?:https?|http2|net|tls|dns|dgram|child_process|worker_threads|cluster)\b|["'](?:https?|http2|net|tls|dns|dgram|child_process|worker_threads)["'])|node:https?\b|node:http2|node:net\b|node:tls|node:dns|node:dgram|node:child_process|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|undici|\bhttps?:\/\/[a-z]|openrouter|api\.anthropic|api\.openai|chat\/completions|\/v1\/messages|WebFetch|WebSearch/i;

test("every evolve module has no network, model or process call in its own text", () => {
  const files = fs.readdirSync(EVOLVE).filter((f) => f.endsWith(".mjs"));
  assert.ok(files.length >= 14, files.join(","));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(EVOLVE, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""), NET, `src/packs/evolve/${f}`);
});

test("nothing reachable from the pack's registrations, the brief block, the checks or the hooks reaches a network or model module", () => {
  const entries = ["index.mjs", "block.mjs", "evidence.mjs", "kinds.mjs", "hooks.mjs", "tools.mjs", "cli.mjs", "insights.mjs"].map((f) => path.join(EVOLVE, f)).concat(path.join(REPO, "src", "packs", "brief-blocks.mjs"));
  const all = new Set();
  for (const e of entries) graph(e, all);
  const names = [...all].map((f) => path.relative(REPO, f).split(path.sep).join("/"));
  assert.ok(names.length > 20, `${names.length} files reached`);
  // Not asserted over the whole graph: the project registry's lock code (memory/projects.mjs) and the verify engine's git helper are existing
  // infrastructure that spawn processes; this test is about network and models.
  const NETONLY = /node:https?\b|node:http2|node:net\b|node:tls|node:dns|node:dgram|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|undici|openrouter|api\.anthropic|api\.openai|chat\/completions|\/v1\/messages/i;
  for (const f of all) {
    const text = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    // The secret-pattern table names key formats of providers: those are data, not calls.
    if (f.endsWith(path.join("security", "secret-patterns.mjs"))) continue;
    assert.doesNotMatch(text, NETONLY, path.relative(REPO, f));
  }
});

test("web research (E4) adds no module that fetches: the agent fetches with the host's tool, the plugin only judges what it hands in", () => {
  const names = fs.readdirSync(EVOLVE);
  for (const n of names) assert.doesNotMatch(n, /fetch|crawl|download/i, n);
  // the web-research modules exist, and they are as free of network and model calls as the rest (the first test reads every file)
  for (const n of ["research.mjs", "sources.mjs", "retire.mjs"]) assert.ok(names.includes(n), n);
});

test("under src/packs/evolve every import is a literal: no computed specifier can reach a module this test does not see", () => {
  for (const f of fs.readdirSync(EVOLVE).filter((n) => n.endsWith(".mjs"))) {
    const text = fs.readFileSync(path.join(EVOLVE, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const m of text.matchAll(/\bimport\s*\(\s*([^)]*?)\s*\)/g)) assert.match(m[1], /^(["'`])[^"'`$]*\1$/, `src/packs/evolve/${f}: import(${m[1]}) is not a literal`);
    assert.doesNotMatch(text, /\brequire\s*\(|createRequire|process\.binding|\beval\s*\(|new Function\s*\(/, `src/packs/evolve/${f}`);
  }
});

test("the network pattern catches a bare builtin and a prefixed one, in an import and in a require", () => {
  const NETPAT = /(?:node:(?:https?|http2|net|tls|dns|dgram|child_process|worker_threads|cluster)\b|["'](?:https?|http2|net|tls|dns|dgram|child_process|worker_threads)["'])/;
  for (const t of ['import https from "https";', 'import net from "net"', 'import { request } from "node:http"', "const h = require('http2')", 'await import("dns")', 'import cp from "child_process"']) assert.match(t, NETPAT, t);
  for (const t of ['import path from "node:path"', 'import fs from "node:fs"', 'const x = "network"']) assert.doesNotMatch(t, NETPAT, t);
});
