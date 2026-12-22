// meta.json shape, taxonomy and tags, provenance and licence, lifecycle and lock: CK-20 to CK-37,
// CK-70 to CK-89.
import { capFindings } from "./caps.mjs";
import { checkLock } from "./lock.mjs";
import { ITEM_LICENSES, STATUSES } from "./schema.mjs";
import { arr, obj, perItem, pick, str } from "./lint-common.mjs";

const semver = (v) => str(v).split("-")[0].split(".").map(Number);
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const WINDOWLESS = ["unsafe", "licence", "leak"];
const GONE = ["retired"];

const shaped = (rule) => (ctx) => pick(ctx.shapeHits, rule);

const eachTag = (ctx, add) => {
  for (const item of ctx.items) {
    const tags = obj(item.meta.tags);
    for (const key of ["stack", "field", "phase", "form"]) {
      for (const v of arr(tags[key])) if (!arr(ctx.tree.vocab[key]).includes(v)) add(item.id, `tags.${key}: ${v} is not in vocab.json`);
    }
    if (arr(tags.stack).length > 1 && arr(tags.stack).includes("any")) add(item.id, "tags.stack: any stands alone");
  }
};

/** The experimental items that have outlived three minor releases. Gated items stay experimental by rule. */
const staleExperimental = (ctx, m) => {
  if (m.tier !== "experimental" || arr(m.gate).length || !m.since) return false;
  const [major, minor] = semver(ctx.version);
  const [sinceMajor, sinceMinor] = semver(m.since);
  return major === sinceMajor && minor - sinceMinor > 3;
};

/** A trigger set is 20 cases for a core item, and at least this for the rest. */
const minCases = (tier) => (tier === "experimental" ? 4 : 6);

export const freshState = (checked, every, today) => {
  const ratio = days(checked, today) / every;
  return ratio < 0.8 ? "ok" : ratio < 1 ? "due" : ratio < 2 ? "overdue" : ratio < 3 ? "late" : ratio < 4 ? "stale" : "lapsed";
};
const CLASS_DAYS = { method: 365, stack: 120, host: 90, legal: 180, learning: 365 };

export const META_RULES = {
  "CK-20": shaped("CK-20"),
  "CK-21": shaped("CK-21"),
  "CK-22": shaped("CK-22"),
  "CK-23": (ctx) => [
    ...shaped("CK-23")(ctx),
    ...ctx.items.filter((i) => Object.values(i.front).some((v) => /[^\x20-\x7e]/.test(String(v)))).map((i) => [i.id, "front matter is plain ASCII only"]),
  ],
  "CK-24": shaped("CK-24"),
  "CK-25": shaped("CK-25"),
  "CK-31": (ctx) => pick(ctx.treeHits, "CK-31"),
  "CK-32": (ctx) => {
    const hits = [];
    eachTag(ctx, (id, message) => hits.push([id, message]));
    return hits;
  },
  "CK-33": perItem(({ meta }, add, ctx) => {
    const also = arr(meta.also);
    if (also.length > 2) add("also: at most 2 categories");
    for (const c of also) {
      if (c === meta.category) add(`also repeats the category ${c}`);
      else if (!Object.hasOwn(ctx.tree.taxonomy.categories, c)) add(`also: ${c} is not a category`);
    }
  }),
  "CK-34": (ctx) => capFindings({ taxonomy: ctx.tree.taxonomy, items: ctx.items }).map((f) => [f.id, f.message]),
  "CK-35": (ctx) => {
    const live = new Set(ctx.items.filter((i) => !GONE.includes(i.meta.status)).map((i) => `${i.meta.category}/${i.meta.sub}`));
    return Object.entries(ctx.tree.taxonomy.categories)
      .flatMap(([category, c]) => Object.keys(c.subs).map((sub) => `${category}/${sub}`))
      .filter((name) => !live.has(name))
      .map((name) => [name, "a sub with no live item", "warn"]);
  },
  "CK-36": perItem(({ meta }, add) => {
    const tags = obj(meta.tags);
    const real = arr(tags.stack).filter((s) => s !== "any");
    if (tags.scope === "generic" && real.length) add(`scope generic has no real stack tag (${real.join(", ")})`);
    if (tags.scope === "stack" && !real.length) add("scope stack needs a real stack tag");
    if (tags.scope === "field" && !arr(tags.field).some((f) => f !== "software")) add("scope field needs a field tag other than software");
  }),
  "CK-37": perItem(({ meta }, add) => {
    if (Object.hasOwn(meta, "serve")) add("serve is derived: a hand-written serve key is refused");
  }),

  "CK-70": perItem(({ meta }, add) => {
    const p = obj(meta.provenance);
    if (p.origin !== "third-party" && !arr(p.lineage).length) add("provenance.lineage is required");
    if (["merged", "adapted"].includes(p.origin) && !Number.isInteger(p.parents)) add("provenance.parents is required");
    if (["adapted", "third-party"].includes(p.origin) && !arr(p.upstream).length && !p.ideas_only) add("provenance.upstream is required");
    if (p.ideas_only && p.origin !== "adapted") add("ideas_only is only for an adapted item");
    if (p.written !== "fresh") add("provenance.written is fresh");
    if (meta.status !== "proposed" && !p.reviewed_on) add("provenance.reviewed_on is required from accepted");
  }),
  "CK-72": (ctx) => [
    ...ctx.notices.findings.map((f) => [f.id, f.message]),
    ...ctx.items.flatMap(({ id, meta }) => {
      const p = obj(meta.provenance);
      const hits = [];
      if (!ITEM_LICENSES.includes(p.license)) hits.push([id, `licence ${p.license} is not ${ITEM_LICENSES.join(" or ")}`]);
      if (p.origin === "adapted") for (const u of arr(p.upstream)) if (!ITEM_LICENSES.includes(u.license)) hits.push([id, `an adapted source may not be ${u.license}: ideas only`]);
      return hits;
    }),
  ],
  "CK-73": perItem(({ meta }, add) => {
    const p = obj(meta.provenance);
    for (const u of arr(p.upstream).map(obj)) {
      if (p.origin === "adapted" && !(/^[0-9a-f]{40}$/.test(str(u.commit)) && u.copyright && typeof u.modified === "boolean")) add(`upstream ${u.name}: commit (40 hex), copyright and modified are required`);
      if (p.origin === "third-party" && !(u.checked && u.modified === false)) add(`upstream ${u.name}: a route card has checked and modified false`);
    }
    if (p.ideas_only && arr(p.upstream).length) add("an ideas_only item has an empty upstream");
  }),
  "CK-74": perItem(({ meta }, add, ctx) => {
    const p = obj(meta.provenance);
    if (p.origin === "merged" && !(p.parents >= 2)) add("a merged item has at least 2 parents");
    if (p.origin === "own" && p.parents > 1) add("an own item has one source: parents says more");
    for (const from of arr(p.derived_from)) if (!ctx.byId.has(from) && !Object.hasOwn(obj(ctx.tree.renames), from)) add(`derived_from ${from} does not resolve`);
  }),
  "CK-75": (ctx) => {
    const hits = [];
    const have = ctx.files.get("THIRD_PARTY_NOTICES.md")?.toString("utf8").replace(/\r\n/g, "\n");
    if (have !== ctx.notices.text) hits.push(["THIRD_PARTY_NOTICES.md", "differs from a rebuild: run build-catalog"]);
    for (const spdx of Object.keys(ctx.tree.licenses)) if (!Object.hasOwn(ctx.notices.licenses, spdx)) hits.push([`licenses/${spdx}.txt`, "no item's source uses this licence"]);
    return hits;
  },

  "CK-80": (ctx) => [
    ...perItem(({ id, meta }, add) => {
      if (!STATUSES.includes(meta.status)) add(`status ${meta.status} is not one of ${STATUSES.join(", ")}`);
      if (meta.status !== "proposed") return;
      if (Object.hasOwn(obj(ctx.tree.released?.items), id)) add("a released item cannot go back to proposed");
      if (ctx.options.release) add("a release build holds no proposed item");
    })(ctx),
    ...(ctx.options.release ? ctx.bundles.filter((b) => b.bundle.status === "proposed").map((b) => [b.id, "a release build holds no proposed bundle"]) : []),
  ],
  "CK-81": perItem(({ id, meta }, add, ctx) => {
    if (!meta.replaced_by) return;
    const seen = new Set([id]);
    let at = meta.replaced_by;
    for (;;) {
      if (seen.has(at)) return add(`replaced_by loops at ${at}`);
      seen.add(at);
      const next = ctx.byId.get(at)?.meta;
      if (!next) return add(`replaced_by ${at} does not resolve`);
      if (next.status === "accepted") return undefined;
      if (!next.replaced_by) return add(`the replaced_by chain ends at ${at}, which is ${next.status}`);
      at = next.replaced_by;
    }
  }),
  // The "2 minor releases" half needs a release history the lock does not hold; the 90 days are checked.
  "CK-82": perItem(({ meta }, add, ctx) => {
    if (ctx.version.includes("-") || WINDOWLESS.includes(meta.status_reason)) return;
    const { status, status_since: since, retire_not_before: until } = meta;
    if (["deprecated", "superseded"].includes(status) && since && until && meta.tier !== "experimental" && days(since, until) < 90) add(`retire_not_before is ${days(since, until)} days after status_since (at least 90)`);
    if (status === "retired" && !(until && since && until <= since)) add("retired without a finished deprecation window (retire_not_before passed)");
  }),
  "CK-83": (ctx) => (ctx.lock ? pick(checkLock(ctx.lock, ctx.tree.released, { renames: ctx.tree.renames, since: Object.fromEntries(ctx.items.map((i) => [i.id, i.meta.since])) }), "CK-83") : []),
  "CK-84": (ctx) => {
    if (!ctx.built.committed) return [];
    return ["catalog.lock.json", "INDEX.md"]
      .filter((name) => ctx.files.get(name)?.toString("utf8").replace(/\r\n/g, "\n") !== ctx.built.committed.get(name).toString("utf8"))
      .map((name) => [name, "differs from a rebuild: run build-catalog"]);
  },
  "CK-85": (ctx) => {
    if (!ctx.built.files) return [];
    const again = ctx.rebuild().files;
    return [...ctx.built.files].filter(([name, bytes]) => !again?.get(name)?.equals(bytes)).map(([name]) => [name, "two builds give different bytes"]);
  },
  "CK-86": perItem(({ meta }, add, ctx) => {
    const last = obj(arr(meta.changes).at(-1));
    if (last.v !== meta.version) add(`the last changes entry is v${last.v}, the version is ${meta.version}`);
    if (str(last.date) > ctx.today) add(`the last changes date ${last.date} is in the future`);
  }),
  // Nightly and release: the answer moves with the clock, so no push is held by it.
  "CK-87": (ctx) => {
    const { nightly, release } = ctx.options;
    if (!nightly && !release) return [];
    const accepted = ctx.items.filter((i) => i.meta.status === "accepted");
    let behind = 0;
    const hits = accepted.flatMap(({ id, meta }) => {
      const f = obj(meta.freshness);
      const every = f.review_every_days ?? CLASS_DAYS[f.class];
      if (!every) return [];
      const state = freshState(meta.checked, every, ctx.today);
      if (state === "overdue" || state === "late") behind++;
      if (state === "late") return [[id, `unverified since ${meta.checked} (late)`, "warn"]];
      return state === "stale" || state === "lapsed" ? [[id, `unverified since ${meta.checked} (${state})`]] : [];
    });
    if (release && behind * 20 > accepted.length) hits.push(["catalog", `${behind} of ${accepted.length} accepted items are late or overdue (at most 5 percent)`]);
    return hits;
  },
  "CK-88": perItem((item, add, ctx) => {
    const m = item.meta;
    const cases = obj(m.eval).cases;
    if (m.tier === "core" && (cases !== 20 || !(obj(m.eval).tier_reached >= 1))) add("a core item has exactly 20 eval cases and tier_reached 1 or more");
    const set = arr(obj(item.trigger).cases);
    if (!item.trigger) add("evals/trigger.json is missing");
    else if (item.trigger.item !== item.id || set.length !== cases || set.length < minCases(m.tier)) add(`evals/trigger.json: item ${item.trigger.item}, ${set.length} cases; meta says ${cases} (at least ${minCases(m.tier)})`);
    if (staleExperimental(ctx, m)) add("experimental for more than 3 minor releases", "warn");
  }),
  "CK-89": (ctx) => {
    const hits = pick(ctx.treeHits, "CK-89");
    const renames = obj(ctx.tree.renames);
    const bundle = new Map(ctx.bundles.map((b) => [b.id, b.bundle]));
    const live = (id) => [ctx.byId.get(id)?.meta, bundle.get(id)].some((x) => x && x.status !== "retired");
    for (const [from, entry] of Object.entries(renames)) {
      const seen = new Set([from]);
      let to = obj(entry).to;
      while (to !== null && !live(to)) {
        if (seen.has(to) || !Object.hasOwn(renames, to)) {
          hits.push([from, `${from} leads to ${to}, which is ${seen.has(to) ? "a loop" : "not a live item or bundle"}`]);
          break;
        }
        seen.add(to);
        to = obj(renames[to]).to;
      }
    }
    for (const id of ctx.shippedIds) if (!ctx.byId.has(id) && !bundle.has(id) && !Object.hasOwn(renames, id)) hits.push([id, "a released id is gone and renames.json does not name it"]);
    for (const [from, entry] of Object.entries(obj(ctx.options.baseRenames))) {
      if (JSON.stringify(renames[from]) !== JSON.stringify(entry)) hits.push([from, "renames.json is append-only: an entry was changed or removed"]);
    }
    if (ctx.lock) hits.push(...pick(checkLock(ctx.lock, ctx.tree.released, { renames, since: {} }), "CK-89"));
    return hits;
  },
};
