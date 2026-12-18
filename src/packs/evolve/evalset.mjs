// Trigger eval sets (packs-2 plan 4.4, E2): a small, sealed list of prompts a skill should fire for and prompts it should not, kept in
//   <ad root>/memory/skill-evals/<projectKey>/<skill>.json     (agent-seal `skill-evals`; never in the repository, never exported)
// and scored by the pure simulator in regress.mjs.
//
// PRIVACY (D3). By default a set is SYNTHETIC: should-fire cases are phrases of the skill's own description and when_to_use, should-not-fire
// cases are phrases of OTHER skills' descriptions. Text the user typed seeds a case only with `evolve.log=snippets` (the one opt-in that
// ever stored prompt text); such a case is marked `src: "snippet"`, is scrubbed, and is IGNORED whenever the log is not on `snippets` (an
// opt-out takes effect at once, without touching the file). Nothing here reads a prompt that the log did not already keep.
//
// At most 30 cases a skill, split 60/40 train/test by position (the first three of every five are train), alternating should-fire and
// should-not-fire so both halves hold both kinds. The seal says "the engine recorded this", never "approved" (security/agent-seal.mjs).
// Node-only, no model, no network.

import { createHash } from "node:crypto";
import { adRoot } from "../../ad-root.mjs";
import { holdsAnySecret, scrub } from "../../wrapup/scrub.mjs";
import { packProjectKey } from "../project-key.mjs";
import { readRecord, writeRecord } from "../store.mjs";
import { MIN_PROMPT_WORDS, promptTokens } from "../trigger-score.mjs";
import { fires } from "./regress.mjs";
import { bareName, logMode, readUsage, safeSkillName } from "./log.mjs";

export const EVAL_STORE = "skill-evals";
export const MAX_CASES = 30;
const MAX_SYNTH_PER_KIND = 15;
const MAX_SNIPPET_FIRE = 6;
const MAX_SNIPPET_SKIP = 4;
const TEXT_MAX = 160;
const MAX_OTHERS = 60;

const sha8 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 8);
const clean = (t) => String(t ?? "").replace(/[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu, " ").replace(/\s+/g, " ").trim();

/** Position → split: the first three of every five are train (60/40). */
export const splitOf = (i) => (i % 5 < 3 ? "train" : "test");

const caseOf = (text, expect, src) => ({ id: sha8(`${expect}|${text}`), text, expect, src });

/**
 * The phrases of a skill's trigger text, the ones a prompt might plausibly echo: its quoted trigger phrases, then the sentences of its
 * description and when_to_use. Each has at least MIN_PROMPT_WORDS scorable words and is at most TEXT_MAX characters. Unique, in order.
 */
export function phrasesOf(meta) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    let t = clean(raw).replace(/^["'“]+|["'”]+$/g, "").replace(/[.;:!?,]+$/, "");
    if (t.length > TEXT_MAX) t = t.slice(0, TEXT_MAX).replace(/\s+\S*$/, "");
    const key = t.toLowerCase();
    if (!t || seen.has(key) || promptTokens(t).length < MIN_PROMPT_WORDS) return;
    seen.add(key);
    out.push(t);
  };
  const sentences = `${meta.description ?? ""}. ${meta.whenToUse ?? ""}`.split(/(?<=[.;!?])\s+|\n+/);
  for (const part of sentences) add(part);
  // the clauses of a long sentence, each a phrase of its own
  for (const part of sentences) if (part.includes(",")) for (const clause of part.split(/,\s*(?:and\s+|or\s+)?/)) add(clause);
  for (const q of meta.triggers ?? []) add(q);
  return out;
}

/** Interleave two lists (a, b, a, b ...) so a cap keeps both. */
function interleave(a, b) {
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

/** The other skills' phrases, one from each skill in turn (sorted by name), so one chatty skill does not fill the set. */
function roundRobin(others, keep) {
  const lists = [...others]
    .sort((x, y) => (x.name < y.name ? -1 : 1))
    .slice(0, MAX_OTHERS)
    .map((m) => phrasesOf(m));
  const out = [];
  for (let round = 0; out.length < keep * 4 && lists.some((l) => l.length > round); round++) {
    for (const l of lists) if (l[round] !== undefined) out.push(l[round]);
  }
  return out;
}

/** The snippet cases the usage log holds for this skill (only when the log is on `snippets`; the caller checks the mode). */
function snippetCases({ meta, others, tokens, root, projectKey, now }) {
  const out = { fire: [], skip: [] };
  if (!projectKey) return out;
  const me = bareName(meta.name);
  const otherNames = new Set(others.map((o) => bareName(o.name)));
  const seen = new Set();
  const events = readUsage({ root, projectKey, now }).events.filter((e) => e.k === "fire" && typeof e.x === "string");
  for (const e of events.reverse()) {
    const own = bareName(e.skill) === me;
    if (!own && !otherNames.has(bareName(e.skill))) continue;
    const s = scrub(clean(e.x), { max: TEXT_MAX });
    const text = clean(s.text);
    // A snippet that was redacted, or still looks like it holds a secret or personal data, is not kept as a case.
    if (!text || s.secrets.length || s.personal || holdsAnySecret(text) || promptTokens(text).length < MIN_PROMPT_WORDS || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    const hit = fires(text, tokens);
    if (own && hit && out.fire.length < MAX_SNIPPET_FIRE) out.fire.push(caseOf(text, "fire", "snippet"));
    else if (!own && !hit && out.skip.length < MAX_SNIPPET_SKIP) out.skip.push(caseOf(text, "skip", "snippet"));
  }
  return out;
}

/**
 * Build a skill's set from the skills as they are now. `meta` is the skill ({ name, description, whenToUse, triggers, tokens });
 * `others` the other skills (same fields). A case is kept only when it starts consistent: a should-fire case must fire the skill, a
 * should-not-fire case must not (the synthetic ones are built from the descriptions, so this drops phrases the scorer cannot see).
 * `snippets`: also use the usage log's prompt snippets (the caller passes true only when evolve.log=snippets).
 * → { cases: [{ id, text, expect, src, split }], source }
 */
export function seedCases({ meta, others = [], snippets = false, root = null, projectKey = null, now = Date.now() }) {
  const tokens = meta.tokens;
  const snip = snippets ? snippetCases({ meta, others, tokens, root, projectKey, now }) : { fire: [], skip: [] };
  const taken = new Set([...snip.fire, ...snip.skip].map((c) => c.text.toLowerCase()));
  const own = phrasesOf(meta).filter((t) => !taken.has(t.toLowerCase()) && fires(t, tokens));
  const foreign = roundRobin(others, MAX_SYNTH_PER_KIND).filter((t) => !taken.has(t.toLowerCase()) && !fires(t, tokens));
  const room = MAX_CASES - snip.fire.length - snip.skip.length;
  const nFire = Math.min(own.length, MAX_SYNTH_PER_KIND, Math.ceil(room / 2));
  const nSkip = Math.min(foreign.length, MAX_SYNTH_PER_KIND, room - nFire);
  const fire = [...snip.fire, ...own.slice(0, nFire).map((t) => caseOf(t, "fire", "synthetic"))];
  const skip = [...snip.skip, ...foreign.slice(0, nSkip).map((t) => caseOf(t, "skip", "synthetic"))];
  const seenIds = new Set();
  const cases = interleave(fire, skip)
    .filter((c) => (seenIds.has(c.id) ? false : (seenIds.add(c.id), true)))
    .slice(0, MAX_CASES)
    .map((c, i) => ({ ...c, split: splitOf(i) }));
  return { cases, source: cases.some((c) => c.src === "snippet") ? "synthetic+snippets" : "synthetic" };
}

const CASE_KEYS = ["id", "text", "expect", "src", "split"];

/** A record's cases, checked field by field (a record is sealed, but its content is read as data all the same). → [] for anything off. */
export function casesOf(rec, { mode = "on" } = {}) {
  if (!rec || !Array.isArray(rec.cases)) return [];
  const out = [];
  const seen = new Set();
  for (const c of rec.cases.slice(0, MAX_CASES)) {
    if (!c || typeof c !== "object") continue;
    if (!/^[0-9a-f]{8}$/.test(String(c.id)) || seen.has(c.id)) continue;
    if (typeof c.text !== "string" || !c.text || c.text.length > TEXT_MAX) continue;
    if (c.expect !== "fire" && c.expect !== "skip") continue;
    if (c.split !== "train" && c.split !== "test") continue;
    const src = c.src === "snippet" ? "snippet" : "synthetic";
    // Real prompts count only while the user's opt-in stands.
    if (src === "snippet" && mode !== "snippets") continue;
    seen.add(c.id);
    out.push({ id: c.id, text: c.text, expect: c.expect, src, split: c.split });
  }
  return out;
}

/** The stored set of a skill, or null (no project key, no file, a record that fails any check). */
export function readSet({ root, projectKey, skill }) {
  if (!projectKey || !safeSkillName(skill)) return null;
  try {
    return readRecord(root, EVAL_STORE, projectKey, bareName(skill));
  } catch {
    return null;
  }
}

/** Write a skill's set (sealed). → { file }. Throws StoreRefusal for a link or a bad name. */
export function writeSet({ root, projectKey, skill, cases, source, now = Date.now() }) {
  const clean = cases.slice(0, MAX_CASES).map((c) => Object.fromEntries(CASE_KEYS.map((k) => [k, c[k]])));
  return writeRecord(root, EVAL_STORE, projectKey, bareName(skill), { skill: bareName(skill), seeded: now, source, cases: clean });
}

/**
 * The set the gate and `packs skills eval` use for a skill: the stored one (real-prompt cases dropped unless the opt-in stands), else
 * a synthetic one built now from `meta`'s own text. → { cases, stored: boolean, source }
 */
export function effectiveSet({ root, projectKey, meta, others, mode }) {
  const rec = readSet({ root, projectKey, skill: meta.name });
  const cases = casesOf(rec, { mode });
  if (cases.length) return { cases, stored: true, source: String(rec.source ?? "synthetic").slice(0, 24) };
  const s = seedCases({ meta, others, snippets: false });
  return { cases: s.cases, stored: false, source: s.source };
}

/** What the gate needs of the other skills: their should-fire cases (stored, else synthetic). */
export function otherSets({ root, projectKey, others, mode }) {
  return others.slice(0, MAX_OTHERS).map((m) => {
    const cases = casesOf(readSet({ root, projectKey, skill: m.name }), { mode });
    if (cases.length) return { name: m.name, cases };
    return { name: m.name, cases: phrasesOf(m).filter((t) => fires(t, m.tokens)).slice(0, MAX_SYNTH_PER_KIND).map((t, i) => ({ ...caseOf(t, "fire", "synthetic"), split: splitOf(i) })) };
  });
}

/** The ad root, project key and log mode a gate or a CLI call works with. Never creates a registry entry. */
export function evalContext({ cwd, env = process.env }) {
  return { root: adRoot({ env }), projectKey: packProjectKey(cwd, { env }), mode: logMode({ env }) };
}
