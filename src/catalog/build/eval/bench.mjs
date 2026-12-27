// The routing bench: every item indexed at once, a bank of queries, and how often the wrong item
// answers. The bank is split by id: `dev` may guide a change to search or to an item's words,
// `frozen` only says whether the change held.
import crypto from "node:crypto";
import { overlapCoefficient, tokens } from "../../../packs/trigger-score.mjs";
import { search } from "../../runtime/search.mjs";
import { exampleQuestions } from "../cases.mjs";
import { BETA_FLOORS, betaFindings, FLOORS } from "../lint-later.mjs";

export const STYLES = Object.freeze(["direct", "paraphrase", "symptom", "goal", "terse", "dictated"]);
const KEYS = ["id", "q", "gold", "acceptable", "harmful", "intent", "stack", "style", "split", "drafter", "batch"];
/** The gated metrics; a lower number is better only for the harmful one. */
export const GATED = Object.freeze({ hit_at_1: "min", recall_at_5: "min", harmful_sibling_rate: "max", no_answer_precision: "min" });

export const splitOf = (id) => (BigInt(`0x${crypto.createHash("sha256").update(id).digest("hex")}`) % 5n < 2n ? "frozen" : "dev");
export const parseBank = (text) => text.split("\n").filter(Boolean).map((line) => JSON.parse(line));

export const normalQuery = (q) => String(q).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const holdsId = (q, id) => new RegExp(`(^|[^a-z0-9-])${id}($|[^a-z0-9-])`, "i").test(q);
/** A query that repeats the item's own description measures nothing. */
export const leaks = (q, description) => overlapCoefficient(tokens(q), tokens(description)) > 0.6;

/** Why a query's text may not be used, or null. */
export function textProblem(q, style) {
  if (typeof q !== "string" || /[^\x20-\x7e]/.test(q)) return "a query is one line of plain ASCII";
  const words = q.trim().split(/\s+/).length;
  if (words < (style === "terse" ? 2 : 4) || words > 40 || q.length > 240) return `${words} words; a query is 4 to 40 words (terse 2 up), at most 240 characters`;
  return null;
}

const shingles = (q) => {
  const w = normalQuery(q).split(" ");
  return new Set(w.length <= 5 ? [w.join(" ")] : w.slice(4).map((_, i) => w.slice(i, i + 5).join(" ")));
};

/** How much of their runs of five words two queries share, 0 to 1. */
function alike(a, b) {
  let shared = 0;
  for (const s of a) if (b.has(s)) shared++;
  return shared / (a.size + b.size - shared);
}
const SAME = 0.8;

/** -> (query) => the id of an item with an example question that is the same query, or all but, or undefined. */
export function repeatsExample(items) {
  const holding = new Map();
  for (const item of items) {
    for (const own of exampleQuestions(item).map(shingles)) for (const s of own) holding.set(s, [...(holding.get(s) ?? []), { id: item.id, own }]);
  }
  return (q) => {
    const set = shingles(q);
    return [...set].flatMap((s) => holding.get(s) ?? []).find(({ own }) => alike(set, own) >= SAME)?.id;
  };
}

/** What the whole bank must hold, as [holds, message]. */
function composition(rows, items) {
  const share = (test, of = rows) => (of.length ? of.filter(test).length / of.length : 0);
  const single = rows.filter((r) => r.intent === "single");
  const inScope = rows.filter((r) => r.intent !== "none");
  const out = [
    [rows.length >= 400, `at least 400 rows, not ${rows.length}`],
    [share((r) => r.intent === "none") >= 0.08, "at least 8 percent with no answer"],
    [share((r) => r.intent === "multi") >= 0.06, "at least 6 percent with several answers"],
    [share((r) => r.stack !== null, inScope) >= 0.1, "at least 10 percent of the in-scope rows name a stack"],
    [share((r) => r.style === "terse" || r.style === "dictated") >= 0.15, "at least 15 percent terse or dictated"],
    [rows.filter((r) => r.harmful?.length).length >= 40, "at least 40 rows with a harmful item"],
    [Math.abs(share((r) => r.split === "frozen") - 0.4) <= 0.03, "frozen rows are 40 percent, give or take 3"],
  ];
  // Search hides an experimental item by default, so a query of its own would only ever miss.
  for (const item of items.filter((i) => i.meta.tier !== "experimental")) {
    for (const split of ["dev", "frozen"]) out.push([single.some((r) => r.split === split && r.gold.includes(item.id)), `${item.id} needs a ${split} query of its own`]);
  }
  const kinds = new Map();
  for (const item of items) kinds.set(item.meta.kind, (kinds.get(item.meta.kind) ?? 0) + 1);
  const goldKind = new Map(items.map((i) => [i.id, i.meta.kind]));
  for (const [kind, n] of kinds) {
    const got = share((r) => r.gold.some((g) => goldKind.get(g) === kind), inScope);
    out.push([got >= Math.min(0.05, n / items.length), `too few queries for the kind ${kind}`]);
  }
  return out;
}

/** Messages for a bank that may not be measured on: shape, ids, repeats, leakage and composition. */
export function bankFindings(rows, items, { composition: whole = true } = {}) {
  const found = [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const ids = new Set();
  const seen = new Map();
  const near = [];
  const exampleOf = repeatsExample(items);
  for (const row of rows) {
    const add = (message) => found.push(`${row.id}: ${message}`);
    if (Object.keys(row).sort().join() !== [...KEYS].sort().join() || ![row.gold, row.acceptable, row.harmful].every(Array.isArray)) {
      add(`a row has exactly ${KEYS.join(", ")}`);
      continue;
    }
    if (!/^q\d{4,5}$/.test(row.id) || ids.has(row.id)) add("an id is q and four or five digits, used once");
    ids.add(row.id);
    if (!STYLES.includes(row.style)) add(`unknown style ${row.style}`);
    const bad = textProblem(row.q, row.style);
    if (bad) add(bad);
    const size = { single: [1, 1], multi: [2, 10], none: [0, 0] }[row.intent];
    if (!size || row.gold.length < size[0] || row.gold.length > size[1]) add(`intent ${row.intent} does not fit its gold list`);
    for (const id of [...row.gold, ...row.acceptable, ...row.harmful]) if (!byId.has(id)) add(`unknown id ${id}`);
    if (row.harmful.some((h) => row.gold.includes(h) || row.acceptable.includes(h))) add("an id cannot be both right and harmful");
    if (row.split !== splitOf(row.id)) add(`split is ${splitOf(row.id)} for this id`);
    for (const id of row.gold) {
      if (holdsId(row.q, id)) add(`holds the id ${id}`);
      if (byId.has(id) && leaks(row.q, byId.get(id).meta.description)) add(`leaks the description of ${id}`);
    }
    const key = normalQuery(row.q);
    if (seen.has(key)) add(`same query as ${seen.get(key)}`);
    else {
      const set = shingles(row.q);
      for (const [other, theirs] of near) if (alike(set, theirs) >= SAME) add(`all but the same query as ${other}`);
      const asked = exampleOf(row.q);
      if (asked) add(`repeats an example question of ${asked}, which search indexes`);
      near.push([row.id, set]);
      seen.set(key, row.id);
    }
    if (JSON.stringify(row).length > 600) add("a row is at most 600 bytes");
  }
  if (whole) found.push(...composition(rows, items).filter(([holds]) => !holds).map(([, message]) => `bank: ${message}`));
  return found;
}

const round = (n) => Number(n.toFixed(4));
const rate = (list, test) => (list.length ? round(list.filter(test).length / list.length) : 0);

/**
 * The metrics of measured rows [{ row, ids (the shortlist a model sees), full (the first 10 of the
 * ranking), status }]. `items` maps an id to { category, kind }.
 */
export function score(measured, items) {
  const rows = measured.map((m) => {
    const right = new Set([...m.row.gold, ...m.row.acceptable]);
    const first = (ids) => ids.findIndex((id) => right.has(id));
    const at = first(m.ids);
    const bad = m.ids.findIndex((id) => m.row.harmful.includes(id));
    return { ...m, at, inFull: first(m.full), bad: bad >= 0 && bad < 3 && (at < 0 || bad < at), near: bad >= 0 && bad < 3, hit: at === 0 };
  });
  const single = rows.filter((r) => r.row.intent === "single");
  const none = rows.filter((r) => r.row.intent === "none");
  const multi = rows.filter((r) => r.row.intent === "multi");
  const by = (key) => {
    const groups = new Map();
    for (const r of single) {
      const name = items.get(r.row.gold[0])?.[key] ?? "?";
      groups.set(name, [...(groups.get(name) ?? []), r]);
    }
    return Object.fromEntries([...groups].sort().map(([name, list]) => [name, rate(list, (r) => r.hit)]));
  };
  return {
    rows: rows.length,
    single: single.length,
    hit_at_1: rate(single, (r) => r.hit),
    recall_at_3: rate(single, (r) => r.at >= 0 && r.at < 3),
    recall_at_5: rate(single, (r) => r.at >= 0 && r.at < 5),
    recall_at_10: rate(single, (r) => r.inFull >= 0 && r.inFull < 10),
    mrr: single.length ? round(single.reduce((n, r) => n + (r.inFull >= 0 && r.inFull < 10 ? 1 / (r.inFull + 1) : 0), 0) / single.length) : 0,
    harmful_sibling_rate: rate(single.filter((r) => r.row.harmful.length), (r) => r.bad),
    clean_hit_at_1: rate(single, (r) => r.hit && !r.near),
    wrong_first: rate(single, (r) => r.status === "ok" && r.ids.length > 0 && !r.hit),
    miss_empty: rate(single, (r) => r.status !== "ok"),
    no_answer_precision: rate(none, (r) => r.status === "no-match"),
    multi_intent_at_5: rate(multi, (r) => r.row.gold.every((g) => r.ids.slice(0, 5).includes(g))),
    category_hit_at_1: by("category"),
    kind_hit_at_1: by("kind"),
  };
}

/** Runs every row through search(), with its stack when it names one. */
export function measure(index, rows) {
  return rows.map((row) => {
    const opts = { query: row.q, stack: row.stack ? [row.stack] : [] };
    const seen = search(index, opts);
    return { row, status: seen.status, ids: seen.cards.map((c) => c.id), full: search(index, { ...opts, limit: 10 }).cards.map((c) => c.id) };
  });
}

/** Items no query of their own finds in the first 5. */
export function orphans(measured) {
  const own = new Set(measured.flatMap((m) => m.row.gold));
  const found = new Set(measured.flatMap((m) => m.row.gold.filter((g) => m.ids.slice(0, 5).includes(g))));
  return [...own].filter((id) => !found.has(id)).sort();
}

/** A version such as 3.6.0-beta.1. */
export const isPrerelease = (version) => /^\d+\.\d+\.\d+-/.test(version ?? "");

/**
 * name -> { gate, stable, way, beta }: what a run for `version` is held to. `gate` is the beta gate only for a
 * prerelease, and only while every beta gate of the file keeps its rules; no version means stable. With `floors` a
 * missing stable gate is its floor, and none is looser than that.
 */
export function gatesFor(thresholds, version, { floors = false } = {}) {
  const usable = isPrerelease(version) && !betaFindings(thresholds).length;
  return Object.fromEntries(Object.entries(GATED).map(([name, way]) => {
    const set = thresholds?.[name]?.gate;
    const [floor] = FLOORS[name];
    const tighter = way === "min" ? Math.max : Math.min;
    const stable = !floors ? set : typeof set === "number" ? tighter(set, floor) : floor;
    const beta = usable ? thresholds?.[name]?.beta?.gate : undefined;
    return [name, { gate: beta ?? stable, stable, way, beta: beta !== undefined }];
  }));
}

export function gateFailures(metrics, thresholds, version) {
  return Object.entries(gatesFor(thresholds, version)).flatMap(([name, { gate, way, beta }]) => {
    if (typeof gate !== "number") return [`${name} has no gate in thresholds.json`];
    const met = way === "min" ? metrics[name] >= gate : metrics[name] <= gate;
    return met ? [] : [`${name} ${metrics[name]} is ${way === "min" ? "under" : "over"} its ${beta ? "beta " : ""}gate ${gate}`];
  });
}

/** The lines that say which gates held and, for a prerelease, what is missing to stable. `metrics` is { split: score() }. */
export function gateLines(metrics, thresholds, version, options) {
  const beta = Object.entries(gatesFor(thresholds, version, options)).filter(([, g]) => g.beta);
  if (!beta.length) return [`gates: the stable ones, for ${version}`];
  const missing = Object.entries(metrics ?? {}).flatMap(([split, m]) => beta.filter(([name, g]) => !(m?.[name] >= g.stable)).map(([name, g]) => `${split} ${name} ${m?.[name] ?? "not recorded"} of ${g.stable}`));
  return [
    `gates: ${version} is a prerelease, held to the beta gate of ${beta.map(([name, g]) => `${name} ${g.gate} (stable ${g.stable})`).join(" and ")}; every other metric to its stable gate`,
    `missing to a stable release: ${missing.join(", ") || "nothing in these numbers"}`,
  ];
}

/** How far under the lowest measured split a new beta gate is set. */
const BETA_MARGIN = 0.01;

/** One line per metric that may have a beta gate: the number to write into thresholds.json after a full run. */
export function betaAdvice(metrics, thresholds) {
  return Object.keys(BETA_FLOORS).map((name) => {
    const [split, low] = Object.entries(metrics).map(([s, m]) => [s, m[name]]).reduce((a, b) => (b[1] < a[1] ? b : a));
    const { gate: stable, beta } = thresholds?.[name] ?? {};
    const now = Math.max(beta?.gate ?? 0, BETA_FLOORS[name]);
    // The small part keeps 0.67 - 0.01 from falling to 0.65 in binary.
    const next = Math.floor((low - BETA_MARGIN) * 100 + 1e-6) / 100;
    const say = low >= stable ? `it meets the stable gate ${stable}, no beta gate is needed`
      : low < now ? `that is under the beta gate ${now}, which only rises: search has to get better first`
        : next > now || beta?.gate === undefined ? `set its beta gate to ${Math.max(next, now)}`
          : `keep its beta gate at ${now}`;
    return `${name}: the lowest is ${split} ${low}: ${say}`;
  });
}
