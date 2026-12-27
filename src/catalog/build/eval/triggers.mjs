// Per-item trigger sets: queries that must find an item and near misses that must not take it from a
// sibling, run over the whole index. The sibling-steal gate is the other direction: a change to one
// item must not take another's query.
import { search } from "../../runtime/search.mjs";
import { catalogTokens } from "../../runtime/tokens.mjs";
import { exampleQuestions, splitOfCase } from "../cases.mjs";
import { leavingOut } from "../index.mjs";
import { arr, obj } from "../lint-common.mjs";
import { classOf } from "../lint-later.mjs";
import { sha256 } from "../lock.mjs";
import { plannedOf } from "../planned.mjs";
import { SKILL_LIKE } from "../schema.mjs";
import { holdsId, leaks, normalQuery, repeatsExample, STYLES, textProblem } from "./bench.mjs";

export { splitOfCase };
/** The share of test cases an item needs, by tier; `experimental` only reports. */
const PASS = { core: 0.85, curated: 0.75, experimental: 0.5 };
/** The share of all its find cases, both splits, it needs as well: a not case passes whenever the item is not found. */
const FIND_SHARE = 0.6;
/** A find case passes when its item is among this many first answers, unless the case has its own `rank_max`. */
const FOUND_WITHIN = 2;
/** An item that misses its shares at that also passes when it reaches them among this many, what a search always shows. */
const SHOWN_WITHIN = 5;
/** A not case fails when the item is among this many first answers and its competitor is not above it. */
const TAKEN_WITHIN = 3;
const CASE_KEYS = ["id", "q", "expect", "rank_max", "competitor", "style", "stack", "kind"];

const casesOf = (item) => arr(item.trigger?.cases).map(obj);

/** -> [{ id, message }] for sets that are missing, ill-formed, leaky or repeated. `planned` is the tree's planned.json. */
export function triggerFindings(items, { bundles = [], bank = [], planned } = {}) {
  const found = [];
  const ids = new Set([...items.map((i) => i.id), ...plannedOf({ items, planned }).keys()]);
  const typed = new Set(bundles.flatMap((b) => arr(b.bundle.members).filter((m) => !m?.on_demand).map((m) => m?.id)));
  const seen = new Map();
  const exampleOf = repeatsExample(items);
  const banked = new Set(bank.map((r) => normalQuery(r.q)));
  for (const item of items) {
    const add = (message) => found.push({ id: item.id, message });
    if (!item.trigger) {
      add("has no trigger set");
      continue;
    }
    const cases = casesOf(item);
    if (item.trigger.schema !== 1 || item.trigger.item !== item.id) add("a trigger set is { schema: 1, item: <its id>, cases }");
    if (JSON.stringify(item.trigger).length > 12000) add("a trigger set is at most 12,000 characters");
    const siblings = arr(item.meta.siblings).map((s) => obj(s).id);
    const own = new Set();
    for (const [i, c] of cases.entries()) {
      const say = (message) => add(`${c.id}: ${message}`);
      const isFind = c.expect === "find";
      if (Object.keys(c).some((k) => !CASE_KEYS.includes(k))) say(`a case holds only ${CASE_KEYS.join(", ")}`);
      if (!isFind && c.expect !== "not") say("expect is find or not");
      if (!new RegExp(`^${isFind ? "f" : "n"}\\d+$`).test(c.id) || own.has(c.id)) say("ids are f<n> for find and n<n> for not, used once");
      own.add(c.id);
      if (!STYLES.includes(c.style) && !(c.style === "near-miss" && !isFind)) say(`style ${c.style}`);
      const bad = textProblem(c.q, c.style);
      if (bad) say(bad);
      if (c.rank_max !== undefined && !(isFind && Number.isInteger(c.rank_max) && c.rank_max >= 1 && c.rank_max <= 5)) say("rank_max is 1 to 5, on a find case");
      if (!isFind) {
        if (!ids.has(c.competitor) || c.competitor === item.id) say(`competitor ${c.competitor} is not another item`);
        else if (siblings.length && !siblings.includes(c.competitor)) say(`competitor ${c.competitor} is not a declared sibling`);
      } else if (c.competitor !== undefined) say("a find case has no competitor");
      for (const id of [item.id, c.competitor].filter(Boolean)) if (holdsId(c.q, id)) say(`holds the id ${id}`);
      if ((c.style === "paraphrase" || c.style === "symptom") && leaks(c.q, item.meta.description)) say("leaks the description");
      const key = normalQuery(c.q);
      if (seen.has(key)) say(`same query as ${seen.get(key)}`);
      else {
        seen.set(key, `${item.id}/${c.id}`);
        const asked = splitOfCase(i) === "test" ? exampleOf(c.q) : undefined;
        if (asked) say(`all but the same query as an example question of ${asked}, so it is not unseen`);
      }
      if (banked.has(key)) say("the query is also in the bank");
    }
    if (cases.filter((c) => c.stack || c.kind).length > 3) add("at most 3 cases use a filter");

    const [fewest, most, find, not, near] = classOf(item.meta, SKILL_LIKE.includes(item.meta.kind) && typed.has(item.id));
    const count = (list, test) => list.filter(test).length;
    const finds = (c) => c.expect === "find";
    const nots = (c) => c.expect === "not";
    const nearMiss = (c) => c.expect === "not" && c.style === "near-miss";
    if (cases.length < fewest || cases.length > most) add(`${cases.length} cases; this item needs ${fewest} to ${most}`);
    if (count(cases, finds) < find || count(cases, nots) < not || count(cases, nearMiss) < near) add(`needs ${find} find, ${not} not and ${near} near-miss cases`);
    const test = cases.filter((_, i) => splitOfCase(i) === "test");
    if (cases.length === 20) {
      for (const [style, n] of [["paraphrase", 3], ["symptom", 2], ["goal", 1], ["terse", 1], ["dictated", 1]]) {
        if (count(cases, (c) => finds(c) && c.style === style) < n) add(`needs ${n} find cases in the ${style} style`);
      }
      if (count(test, finds) < 3 || !test.some((c) => finds(c) && c.style === "paraphrase") || count(test, nots) < 3 || count(test, nearMiss) < 2) {
        add("the test split needs 3 find (one a paraphrase) and 3 not (two near-miss)");
      }
    } else if (cases.length >= fewest) {
      const need = item.meta.tier === "experimental" ? 1 : 2;
      if (count(test, finds) < need || !test.some(nots)) {
        add(need === 1 ? "the test split needs a find and a not case" : "the test split needs two find cases and a not case: add cases (case i, from 0, is test when i % 5 is 3 or 4), never reorder, because a train case has been seen by writers");
      }
    }
  }
  return found;
}

const answerIds = (index, c, limit = 10) => search(index, { query: c.q, limit, stack: c.stack ? [c.stack] : [], kind: c.kind }).cards.map((card) => card.id);

/**
 * The answer to case `i` of an item's set. Search indexes the train finds, and an indexed question finds its own
 * item whatever the item says and whatever another one took. So each is asked with itself left out of the index.
 */
const caseIds = (index, item, c, i, limit) => {
  const ask = () => answerIds(index, c, limit);
  return c.expect === "find" && splitOfCase(i) === "train" ? leavingOut(index, item, c.q, ask) : ask();
};

/** The two shares of a set's results: how many test cases pass, and how many finds of both splits; `failed` says which is missed. */
function sharesOf(results, share) {
  const test = results.filter((r) => r.split === "test");
  const passed = test.filter((r) => r.pass).length;
  const all = results.filter((r) => r.expect === "find");
  const allFinds = { passed: all.filter((r) => r.pass).length, total: all.length };
  const failed = [];
  // an empty split or a set with no find case gives no share, so it fails
  if (!(passed / test.length >= share)) failed.push(`${passed} of ${test.length} test cases pass, under ${share * 100} percent of the test split`);
  if (!(allFinds.passed / allFinds.total >= FIND_SHARE)) failed.push(`${allFinds.passed} of ${allFinds.total} find cases pass over both splits, under ${FIND_SHARE * 100} percent`);
  return { test, passed, allFinds, failed };
}

/**
 * One result per item with a set: { id, ok, within, failed, passed, total (test split), finds (of those), allFinds (both
 * splits), trained, failures }. `within` is 2 or 5, the number of first answers at which the item reaches both shares,
 * or null. `failed` says which share is missed when it is null; for `experimental` it only reports. The counts and
 * `failures` are always those at two, so that an item let through at five still shows what to improve. `exempt` is true
 * when the item misses its shares and only its entry in eval-exempt.json lets it through; `ok` is true then as well.
 */
export function runTriggers(index, items) {
  return items.filter((i) => i.trigger).map((item) => {
    const asked = casesOf(item).map((c, i) => ({ c, i, top: caseIds(index, item, c, i) }));
    const resultsAt = (found) => asked.map(({ c, i, top }) => {
      const at = top.indexOf(item.id);
      const rival = top.indexOf(c.competitor);
      const pass = c.expect === "find" ? at >= 0 && at < (c.rank_max ?? found) : at < 0 || at >= TAKEN_WITHIN || (rival >= 0 && rival < at);
      return { case: c.id, q: c.q, expect: c.expect, split: splitOfCase(i), pass, top: top.slice(0, 5) };
    });
    const share = PASS[item.meta.tier];
    const results = resultsAt(FOUND_WITHIN);
    const { test, passed, allFinds, failed: missed } = sharesOf(results, share);
    const within = !missed.length ? FOUND_WITHIN : !sharesOf(resultsAt(SHOWN_WITHIN), share).failed.length ? SHOWN_WITHIN : null;
    const failed = within ? [] : missed;
    const misses = item.meta.tier !== "experimental" && failed.length > 0;
    const exempt = misses && Boolean(item.exempt);
    return {
      id: item.id,
      ok: !misses || exempt,
      exempt,
      within,
      failed,
      allFinds,
      passed,
      total: test.length,
      finds: { passed: test.filter((r) => r.pass && r.expect === "find").length, total: test.filter((r) => r.expect === "find").length },
      trained: results.filter((r) => r.split === "train" && r.pass).length,
      failures: results.filter((r) => !r.pass),
    };
  });
}

/** The exempt items that pass without it, so that their entries go. Only a run over the whole catalog can say so. */
export function needlessExemptions(items, results) {
  const needed = new Set(results.filter((r) => r.exempt).map((r) => r.id));
  const ran = new Set(results.map((r) => r.id));
  return items.filter((i) => i.exempt && ran.has(i.id) && !needed.has(i.id)).map((i) => i.id);
}

/** What of an item search ranks by: the hash of its text as it ships, and its example questions, which that hash leaves out. */
const rankedSha = (row, item) => {
  const asked = item ? exampleQuestions(item) : [];
  const text = row.text_sha ?? row.sha;
  return asked.length ? `${text}+${sha256(JSON.stringify(asked)).slice(0, 12)}` : text;
};

/**
 * Where each query's own item stands now: { items: { id: what it is ranked by }, ranks: { key:
 * { gold, rank, within, above } } }. A key is <item>/<case> for a find case and the row id for a frozen bank row.
 */
export function goldRanks(index, items, bank) {
  const ranks = {};
  const add = (key, gold, within, query, ids = answerIds(index, query, 20)) => {
    const at = ids.indexOf(gold);
    ranks[key] = { gold, rank: at < 0 ? null : at + 1, within, above: at < 0 ? ids.slice(0, within) : ids.slice(0, at) };
  };
  for (const item of items) {
    for (const [i, c] of casesOf(item).entries()) {
      if (c.expect !== "find") continue;
      add(`${item.id}/${c.id}`, item.id, c.rank_max ?? FOUND_WITHIN, c, caseIds(index, item, c, i, 20));
    }
  }
  for (const row of bank) if (row.intent === "single" && row.split === "frozen") add(row.id, row.gold[0], 1, row);
  const byId = new Map(items.map((i) => [i.id, i]));
  return { items: Object.fromEntries(index.rows.map((r) => [r.id, rankedSha(r, byId.get(r.id))])), ranks };
}

/**
 * The queries an added or changed item took from another since `baseline` (a goldRanks result of the
 * last release): the gold item stood within its rank then, does not now, and a changed item is above it.
 */
export function steals(now, baseline) {
  const changed = new Set(Object.keys(now.items).filter((id) => now.items[id] !== baseline.items[id]));
  return Object.entries(now.ranks).flatMap(([query, cur]) => {
    const was = baseline.ranks[query];
    if (!was || was.gold !== cur.gold || was.rank === null || was.rank > cur.within || (cur.rank !== null && cur.rank <= cur.within)) return [];
    const by = cur.above.filter((id) => changed.has(id) && id !== cur.gold);
    return by.length ? [{ query, from: cur.gold, by, was: was.rank, rank: cur.rank }] : [];
  });
}

/**
 * The items whose description now shares a word with fewer of their own find queries than the one at
 * the last baseline did. Search ranks hardly move on a description, and a host decides from it alone.
 */
export function weakened(items, before = {}) {
  // Nearly every description opens "Use when".
  const words = (text) => catalogTokens(text).filter((w) => w !== "use" && w !== "when");
  return items.flatMap((item) => {
    const old = before[item.id];
    if (old === undefined || old === item.meta.description) return [];
    const queries = casesOf(item).filter((c) => c.expect === "find").map((c) => words(c.q));
    const covered = (description) => {
      const held = new Set(words(description));
      return queries.filter((q) => q.some((w) => held.has(w))).length;
    };
    const [now, was] = [covered(item.meta.description), covered(old)];
    return now < was ? [{ id: item.id, now, was, of: queries.length }] : [];
  });
}
