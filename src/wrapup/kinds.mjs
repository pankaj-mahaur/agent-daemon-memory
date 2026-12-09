// The proposal kinds the wrap-up loop writes (13 §4), their tiers and what each needs.
//
// Tier A: low risk, chosen by the first batch key. Tier B: shown as a diff or a new file; in
// the first batch too (owner decision, 9 Dec 2026: docs join the first key). Tier C changes
// what agents do (skills, rules): per item, never in a batch. Every kind is applied only by
// the user's own review command (apply.mjs, behind the review token).
//
// Kinds in 13 §4 not built yet (skill-retire, rule-suggest, guard-rule, memory-file,
// recurring-mistake, memory-stale, backlog-item, eval-case, setup-hint) are refused by the
// validator with a plain reason: a model that names one is told so, nothing is stored.

import { PRODUCT } from "../product.mjs";

export const KINDS = Object.freeze({
  "skill-new": { tier: "C", family: "skill", needs: "body", label: "new skill" },
  "skill-update": { tier: "C", family: "skill", needs: "edits", label: "skill edit" },
  "skill-lesson": { tier: "C", family: "skill", needs: "append", label: "skill lesson" },
  "doc-update": { tier: "B", family: "doc", needs: "edits", label: "doc edit" },
  "doc-new": { tier: "B", family: "doc", needs: "body", label: "new doc" },
  learning: { tier: "A", family: "learning", needs: "text", label: "note" },
  handoff: { tier: "A", family: "handoff", needs: "body", label: "handoff" },
  "test-gap": { tier: "A", family: "test-gap", needs: "text", label: "test gap" },
});

export const KIND_NAMES = Object.freeze(Object.keys(KINDS));
export const NOT_BUILT = Object.freeze(["skill-retire", "rule-suggest", "guard-rule", "memory-file", "recurring-mistake", "memory-stale", "backlog-item", "eval-case", "setup-hint", "correction"]);

export const tierOf = (kind) => KINDS[kind]?.tier ?? "C";
/** What the first batch key may choose: tier A and B (docs included). Never tier C. */
export const batchable = (kind) => tierOf(kind) !== "C";

/** Plain words for `review --kind <word>`: a kind, or a family (skills, docs, notes). */
export function kindsOfWord(word) {
  const w = String(word ?? "").toLowerCase().replace(/s$/, "");
  const alias = { note: "learning", correction: "learning", doc: "doc", skill: "skill", handoff: "handoff", "test-gap": "test-gap", testgap: "test-gap" };
  const fam = alias[w] ?? w;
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
