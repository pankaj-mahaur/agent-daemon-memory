// Links between items and bundles: CK-50 to CK-54, CK-94 and the graph checks CK-110 to CK-121.
import { plainMentions, plannedOf, staleEntries } from "./planned.mjs";
import { findTokens } from "./render.mjs";
import { ATTACHABLE, LINK_KEYS, PHASES, SKILL_LIKE } from "./schema.mjs";
import { arr, linesOf, obj, perItem, pick, proseOf, section, str, textsOf } from "./lint-common.mjs";

const linksOf = (meta) => LINK_KEYS.flatMap((k) => arr(obj(meta.links)[k]));
const gated = (item) => arr(item?.meta.gate).length > 0;
const membersOf = (b) => arr(b.bundle.members).map(obj);
const journey = (b) => arr(b.bundle.form).includes("journey");
const phases = (meta) => arr(obj(meta?.tags).phase).map((p) => PHASES.indexOf(p)).filter((i) => i >= 0);
const perBundle = (check) => (ctx) => {
  const hits = [];
  for (const b of ctx.bundles) check(b, (message, severity) => hits.push([b.id, message, severity]), ctx);
  return hits;
};
/** True when version `a` is later than `b`; no version yet (null) is the latest of all. */
const later = (a, b) => {
  if (a === b || b === null) return false;
  if (a === null) return true;
  const [x, y] = [a, b].map((v) => String(v).split("-")[0].split(".").map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

/** Members must not go back in phase; a member with no item (a shipped name) is passed over. */
function phaseOrder(b, add, ctx) {
  let at = 0;
  for (const m of membersOf(b)) {
    const own = phases(ctx.byId.get(m.id)?.meta);
    if (!own.length) continue;
    const first = Math.min(...own);
    if (first < at) add(`${m.id} (${PHASES[first]}) comes after a member of a later phase`);
    at = Math.max(at, first);
  }
}

/** Every id on a cycle of the graph `edges` (id -> ids). */
function cycles(edges) {
  const done = new Set();
  const found = new Set();
  const walk = (id, path) => {
    const at = path.indexOf(id);
    if (at >= 0) return path.slice(at).forEach((x) => found.add(x));
    if (done.has(id)) return undefined;
    for (const next of edges.get(id) ?? []) walk(next, [...path, id]);
    done.add(id);
    return undefined;
  };
  for (const id of edges.keys()) walk(id, []);
  return [...found];
}

export const GRAPH_RULES = {
  "CK-50": (ctx) => [
    ...pick(ctx.treeHits, "CK-50"),
    ...perItem((item, add) => {
      const { meta } = item;
      const declared = new Set([...linksOf(meta), ...arr(meta.siblings).map((s) => obj(s).id), meta.parent]);
      const names = new Set([...ctx.byId.keys(), ...plannedOf(ctx.tree).keys(), ...Object.keys(ctx.tree.shippedNames.names)]);
      const tokens = findTokens(item.itemMd ?? "");
      if (tokens.length > 12) add(`item.md: ${tokens.length} link tokens (at most 12)`);
      for (const [file, text] of textsOf(item)) {
        for (const t of findTokens(text)) if (t.kind === "item" && !declared.has(t.name)) add(`${file}: <<item:${t.name}>> is not declared in links, siblings or parent`);
        for (const l of linesOf(text)) {
          if (l.kind === "fence" && /<<(item|shipped):/.test(l.text)) add(`${file}: a link token inside a code fence`);
          if (l.kind !== "prose") continue;
          if (file !== "item.md" && /\]\((?!https?:)[^)]*\.md[)#]/.test(l.text)) add(`${file}: a relative link to another file`);
          for (const [, name] of l.text.matchAll(/(?:^|[\s(`])\/([a-z][a-z0-9-]+)(?![\w/.:-])/g)) if (names.has(name)) add(`${file}: /${name} as plain text: use a link token`);
        }
      }
    })(ctx),
  ],
  "CK-51": (ctx) => [
    ...pick(ctx.treeHits, "CK-51"),
    ...staleEntries(ctx.tree),
    ...plainMentions(ctx.tree),
    ...perItem(({ meta, body }, add) => {
      for (const to of linksOf(meta)) if (ctx.byId.get(to)?.meta.status === "retired") add(`link target ${to} is retired`);
      for (const key of LINK_KEYS) if (arr(obj(meta.links)[key]).length > 8) add(`links.${key} holds more than 8 ids`);
      if (meta.replaced_by && !ctx.byId.has(meta.replaced_by)) add(`replaced_by ${meta.replaced_by} does not resolve`);
      for (const from of arr(obj(meta.provenance).derived_from)) if (!ctx.byId.has(from) && !Object.hasOwn(obj(ctx.tree.renames), from)) add(`derived_from ${from} does not resolve`);
      const named = new Set(findTokens(body).map((t) => t.name));
      for (const to of arr(obj(meta.links).requires)) if (!named.has(to)) add(`required item ${to} has no token in the body`, "warn");
    })(ctx),
  ],
  "CK-52": perItem(({ meta, id }, add, ctx) => {
    for (const s of arr(meta.siblings).map(obj)) {
      if (!str(s.note).trim()) add(`sibling ${s.id} has no note`);
      if (ctx.byId.has(s.id) && !arr(ctx.byId.get(s.id).meta.siblings).some((x) => obj(x).id === id)) add(`sibling ${s.id} does not list ${id} back`);
    }
  }),
  "CK-53": (ctx) => [
    ...pick(ctx.treeHits, "CK-53"),
    ...perItem((item, add) => {
      const { meta, id } = item;
      if (meta.parent != null) {
        if (!ATTACHABLE.includes(meta.kind)) add(`parent is only for ${ATTACHABLE.join(" and ")}`);
        const kind = ctx.byId.get(meta.parent)?.meta.kind;
        if (kind && !["skill", "workflow", "preset"].includes(kind)) add(`parent ${meta.parent} is a ${kind}, not a skill, workflow or preset`);
      }
      const attached = ctx.items.filter((i) => i.meta.parent === id).length;
      if (attached > 4) add(`${attached} attached items (at most 4)`);
      for (const [name, text] of Object.entries(item.refs)) {
        if (!(item.itemMd ?? "").includes(`${name}.md`)) add(`references/${name}.md is named by no line of item.md`);
        if (name.startsWith("stack-") && !arr(ctx.tree.vocab.stack).includes(name.slice(6))) add(`references/${name}.md: ${name.slice(6)} is not a stack tag`);
        if (Object.keys(item.refs).some((other) => other !== name && text.includes(`${other}.md`))) add(`references/${name}.md links to another reference`);
      }
    })(ctx),
  ],
  "CK-54": perItem(({ meta, id }, add, ctx) => {
    const seen = new Set([id]);
    const queue = [...arr(obj(meta.links).requires)];
    while (queue.length) {
      const next = queue.shift();
      if (seen.has(next)) continue;
      seen.add(next);
      const to = ctx.byId.get(next)?.meta;
      if (!to) add(`required item ${next} does not exist`);
      else if (to.status === "retired" || (ctx.options.release && to.status === "proposed")) add(`required item ${next} is ${to.status} and cannot be installed`);
      else queue.push(...arr(obj(to.links).requires));
    }
  }),

  "CK-94": (ctx) => [
    ...pick(ctx.treeHits, "CK-94"),
    ...perBundle((b, add) => {
      const members = membersOf(b);
      const found = members.map((m) => ({ ...m, item: ctx.byId.get(m.id)?.meta }));
      if (members.length > 24) add(`${members.length} members (at most 24)`);
      // A shipped member counts too: it is typed by name.
      const typed = found.filter((m) => !m.on_demand && (!m.item || SKILL_LIKE.includes(m.item.kind))).length;
      if (typed > 15) add(`${typed} typed members (at most 15)`);
      const ids = members.map((m) => m.id);
      for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add(`member ${id} appears twice`);
      for (const m of found) {
        if (m.item?.status === "retired") add(`member ${m.id} is retired`);
        if (gated({ meta: obj(m.item) }) && !m.optional) add(`gated member ${m.id} must be optional`);
      }
      const listed = found.filter((m) => m.item?.delivery === "listed").reduce((n, m) => n + str(m.item.description).length, 0);
      const budget = obj(b.bundle.budget).listed_chars ?? 0;
      if (listed > budget) add(`listed descriptions take ${listed} characters (budget.listed_chars is ${budget})`);
      phaseOrder(b, add, ctx);
      arr(b.bundle.steps).map(obj).forEach((step, i) => {
        if (step.n !== i + 1) add(`step ${i + 1} is numbered ${step.n}`);
        if (!ids.includes(step.member)) add(`step ${step.n}: ${step.member} is not a member`);
        if (!str(step.stop)) add(`step ${step.n} has no stop`);
      });
    })(ctx),
  ],

  "CK-110": (ctx) => {
    const edges = new Map([...ctx.byId].map(([id, i]) => [id, [...arr(obj(i.meta.links).requires), ...(i.meta.parent ? [i.meta.parent] : [])]]));
    for (const b of ctx.bundles) edges.set(b.id, membersOf(b).map((m) => m.id));
    return cycles(edges).map((id) => [id, "is on a cycle of requires, parent or bundle membership"]);
  },
  // meta.json holds no wave: the version an item first shipped in stands for it.
  "CK-111": perItem(({ meta }, add, ctx) => {
    for (const id of arr(obj(meta.links).requires)) {
      const to = ctx.byId.get(id)?.meta;
      if (!to) continue;
      if (later(to.since, meta.since)) add(`requires ${id}, which ships later (${to.since}) than this item (${meta.since})`);
      else if (meta.tier === "core" && to.tier === "experimental") add(`a core item requires the experimental ${id}`);
    }
  }),
  // Stub until the hub items exist: the hub list is handed in.
  "CK-112": perItem(({ meta }, add, ctx) => {
    for (const hub of arr(ctx.options.graph?.hubs)) if (linksOf(meta).includes(hub) && ctx.byId.get(hub)?.meta.status !== "accepted") add(`links to the hub ${hub}, which is not accepted`);
  }),
  "CK-113": perBundle((b, add, ctx) => journey(b) && phaseOrder(b, add, ctx)),
  "CK-114": perBundle((b, add, ctx) => {
    if (!journey(b)) return;
    const released = ctx.tree.released;
    for (const m of membersOf(b)) {
      if (!ctx.byId.has(m.id) && !Object.hasOwn(ctx.tree.shippedNames.names, m.id)) add(`member ${m.id} is added before its item exists`);
      else if (Object.hasOwn(obj(released?.bundles), b.id) && ctx.byId.has(m.id) && !Object.hasOwn(obj(released.items), m.id) && !m.optional) add(`member ${m.id} is new in a released journey: optional in its first release`);
    }
  }),
  // Held ids are never in the public tree; folded ones are the old names of renames.json.
  "CK-115": (ctx) => {
    const folded = (id) => Object.hasOwn(obj(ctx.tree.renames), id);
    const bad = (id) => folded(id) || gated(ctx.byId.get(id));
    return [
      ...perItem(({ meta }, add) => {
        for (const id of arr(obj(meta.links).requires)) if (bad(id)) add(`requires ${id}, which is gated or folded`);
      })(ctx),
      ...perBundle((b, add) => {
        for (const m of membersOf(b)) if (!m.optional && bad(m.id)) add(`${m.id} is gated or folded and must not be a fixed member`);
      })(ctx),
    ];
  },
  "CK-116": perItem(({ meta }, add, ctx) => {
    const own = phases(meta);
    for (const id of arr(obj(meta.links).next)) {
      const to = ctx.byId.get(id)?.meta;
      if (!to) add(`next target ${id} does not exist`, "warn");
      else if (own.length && phases(to).length && !arr(to.tags?.phase).includes("learn") && Math.max(...phases(to)) < Math.min(...own) - 1) add(`next ${id} moves more than one phase back`, "warn");
    }
  }),
  "CK-117": perItem(({ meta, body }, add) => {
    if (!["workflow", "preset"].includes(meta.kind) || meta.delivery !== "typed") return;
    if (!/wrap-up/.test((section(body, "Done means")?.lines ?? []).join("\n"))) add("## Done means must hand lessons to wrap-up");
  }),
  "CK-118": perItem((item, add, ctx) => {
    const overlay = (id) => arr(ctx.byId.get(id)?.meta.tags?.form).includes("overlay");
    const to = [...linksOf(item.meta), ...arr(item.meta.siblings).map((s) => obj(s).id), ...findTokens(item.itemMd ?? "").map((t) => t.name)];
    for (const id of new Set(to)) if (overlay(id)) add(`links to the overlay ${id}`);
    if (textsOf(item).some(([, t]) => /catalog-derives/.test(proseOf(t)))) add("carries catalog-derives: that marks a local add-on");
  }),
  // Stub until the journeys file exists: { "journeys": { "<recipe id>": ["<next id>", ...] } }.
  "CK-119": (ctx) => Object.entries(obj(ctx.options.journeys?.journeys)).flatMap(([id, steps]) => {
    const want = arr(obj(ctx.byId.get(id)?.meta.links).next);
    return JSON.stringify(want) === JSON.stringify(steps) ? [] : [[id, `journeys.json steps differ from links.next (${want.join(", ") || "none"})`]];
  }),
  "CK-120": perItem(({ meta }, add) => {
    for (const s of arr(meta.siblings).map(obj)) if (!/^use\b.*\b(when|for)\b/i.test(str(s.note)) || str(s.note).length > 120) add(`sibling note for ${s.id} is a "use when" or "use for" line of at most 120 characters`);
  }),
  // Stub until the fallback rows exist: the ids are handed in.
  "CK-121": (ctx) => arr(ctx.options.graph?.fallbacks).filter((id) => ctx.byId.get(id)?.meta.status !== "accepted").map((id) => [id, "a fallback id must exist and be accepted"]),
};
