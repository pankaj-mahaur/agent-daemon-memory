// The recipe lint over one workflow or preset, pure like checkPack: CK-100 to CK-108. It reads the
// `### Parameters` table that opens `## Steps` (a missing table is CK-42's finding).
import { arr, obj, section, sectionsOf, stringsOf } from "./lint-common.mjs";

/** The tiers a role may name, and the most agents a run of each size may ever spawn. */
const TIERS = ["fast", "balanced", "deep", "max", "inherit"];
const CEILING = { glance: 3, light: 9, full: 31, wide: 24 };
const MODEL = /\b(?:opus|sonnet|haiku|gpt-?\d[\w.-]*|claude-(?:opus|sonnet|haiku|fable|\d)[\w.-]*|gemini-\d[\w.-]*)\b/i;

/** The Parameters table as { field: value }, or null. */
export function parameters(body) {
  const lines = section(body, "Steps")?.lines.filter((l) => l.trim());
  if (lines?.[0].trim() !== "### Parameters") return null;
  const out = {};
  for (const line of lines.slice(1)) {
    const row = /^\s*\|([^|]*)\|(.*)\|\s*$/.exec(line);
    if (!row) break;
    const field = row[1].replace(/`/g, "").trim().toLowerCase();
    if (field && field !== "field" && !/^[:-]+$/.test(field)) out[field] = row[2].replace(/`/g, "").trim();
  }
  return out;
}

/** The agent calls a cost line adds up to: numbers, +, x and brackets; words are labels. Null if it is no sum. */
export function costLine(text) {
  const tokens = String(text).replace(/(\d)\s*[x×*]\s+/g, "$1 * ").match(/\d+|[+*()]/g) ?? [];
  let at = 0;
  const factor = () => {
    const t = tokens[at++];
    if (t === "(") {
      const v = sum();
      return tokens[at++] === ")" ? v : NaN;
    }
    return /^\d+$/.test(t ?? "") ? Number(t) : NaN;
  };
  const product = () => {
    let v = factor();
    while (tokens[at] === "*" || tokens[at] === "(") {
      if (tokens[at] === "*") at++;
      v *= factor();
    }
    return v;
  };
  function sum() {
    let v = product();
    while (tokens[at] === "+") {
      at++;
      v += product();
    }
    return v;
  }
  const value = sum();
  return at === tokens.length && Number.isFinite(value) ? value : null;
}

const capOf = (caps, name) => Number(new RegExp(`\\b${name}\\s*:?\\s*(\\d+)`, "i").exec(caps)?.[1] ?? NaN);

/**
 * -> [{ rule, message }] for one recipe. `known` is { roles, cards, templates }: the shipped role names,
 * the agent card ids and the template ids.
 */
export function checkRecipe({ meta, body }, known) {
  const found = [];
  const add = (rule, message) => found.push({ rule, message });
  const table = parameters(body);
  if (!table) return found;
  const shape = (table.shape ?? "").split(/[\s,(]/)[0].toLowerCase();
  const size = (table.size ?? "full").split(/[\s,/(]/)[0].toLowerCase();
  const looping = ["loop", "panel"].includes(shape);
  const stop = table.stop ?? "";

  if (looping) {
    if (!table["stop.check"] && !/\bcheck\b/i.test(stop)) add("CK-100", `a ${shape} recipe states the stop check`);
    if (!table.caps && !/\bcaps\b/i.test(stop)) add("CK-100", `a ${shape} recipe states caps`);
    if (!table.stagnation && !/\bstagnation\b/i.test(stop)) add("CK-100", `a ${shape} recipe states stagnation`);
  }

  const caps = table.caps ?? "";
  const perRun = capOf(caps, "perRun");
  const cost = table["cost-line"] === undefined ? undefined : costLine(table["cost-line"]);
  if (["loop", "panel", "fanout", "tournament"].includes(shape) && (Number.isNaN(perRun) || cost === undefined)) add("CK-101", `a ${shape} recipe states caps perRun and a cost-line`);
  if (cost === null) add("CK-101", "the cost-line is not a sum of agent calls");
  if (cost > perRun) add("CK-101", `the cost line is ${cost} calls, over perRun ${perRun}`);
  const ceiling = CEILING[size] ?? 31;
  if (perRun > ceiling && !/review note/i.test(caps)) add("CK-101", `perRun ${perRun} is over the ceiling ${ceiling} with no review note`);

  const roles = (table.roles ?? "").split(",").map((r) => r.trim()).filter((r) => r && r !== "none");
  for (const entry of roles) {
    const m = /^([a-z-]+)(?:\s*:\s*([a-z0-9-]+))?(?:\s*\(([^)]*)\))?$/.exec(entry);
    if (!m || !known.roles.has(m[1])) add("CK-102", `role "${entry}" is not a shipped role (role: card-id (tier))`);
    else if (!m[2] || !known.cards.has(m[2])) add("CK-102", `role ${m[1]}: ${m[2] ?? "no card id"} is not an agent card`);
    if (m?.[3] && !TIERS.includes(m[3].trim())) add("CK-103", `role ${m[1]} names a tier or inherit, not "${m[3]}"`);
  }
  if ([body, ...stringsOf(meta).map(([, s]) => s)].some((s) => MODEL.test(s))) add("CK-103", "a model name; recipes name tiers only");

  const isolation = (table.isolation ?? "").split(/[\s,(]/)[0];
  const gate = table.gate ?? "";
  const has = (word) => new RegExp(`\\b${word}\\b`).test(gate);
  // No item says its class, so a class default cannot be read here: both rows are written out.
  if (!gate) add("CK-104", "the Parameters table has a gate row");
  if (!isolation) add("CK-105", "the Parameters table has an isolation row");
  // A workspace alone is also where a read-only run may sit; an implementer or a lane always writes.
  const writes = /\bimplementers?\b/i.test(`${table.roles ?? ""} ${table["cost-line"] ?? ""}`) || isolation === "lane" || (isolation === "workspace" && !has("hands-off"));
  if (gate && writes) {
    if (!(has("plan") || has("part")) || !has("per-action")) add("CK-104", "a writing recipe names a gate with plan or part, and per-action");
  } else if (has("review") && !has("per-action")) add("CK-104", "a drafting recipe names review and per-action");
  if (has("hands-off") && !has("plan")) {
    if (isolation && !["none", "workspace"].includes(isolation)) add("CK-105", `a read-only recipe has isolation none or workspace, not ${isolation}`);
    if (/`(?:Write|Edit|MultiEdit|NotebookEdit)`/.test(body)) add("CK-105", "a read-only recipe names a write tool");
  }

  for (const entry of (table.artifacts ?? "").split(",").map((a) => a.trim()).filter((a) => a && a !== "none")) {
    const [, id, fallback] = /^([a-z0-9-]+)(?:\s*\(fallback:\s*([a-z0-9-]+)\))?$/.exec(entry) ?? [];
    if (!id || !(known.templates.has(id) || known.templates.has(fallback))) add("CK-106", `artifact ${entry} is not a template id (or a held id with its fallback)`);
  }

  if (looping) {
    for (const label of ["converged", "capped"]) if (!new RegExp(`\\b${label}\\b`).test(body)) add("CK-107", `result label ${label} is not listed`);
  }
  if (/\bcapped\b`?\s*(?:=|->|:|is|as|means|counts as)\s*`?converged\b/i.test(body)) add("CK-107", "capped is never reported as converged");

  if (capOf(caps, "wave") > 3 && !/\bwave\b[^.\n]*\bbecause\b/i.test(`${caps}\n${body}`)) add("CK-108", "a wave above 3 agents says why (a sentence with wave ... because)");
  return found;
}

/** The card ids of the agent items: each agent's id, and the cards of a role-card set. */
export const cardIds = (items) => new Set(items.filter((i) => i.meta.kind === "agent").flatMap((i) => [i.id, ...sectionsOf(i.body).filter((s) => s.title.startsWith("Card ")).map((s) => s.title.slice(5))]));

const ran = new WeakMap();
function recipeFindings(ctx) {
  if (!ran.has(ctx)) {
    const known = { roles: new Set(ctx.options.roles), cards: cardIds(ctx.items), templates: new Set(ctx.items.filter((i) => i.meta.kind === "template").map((i) => i.id)) };
    ran.set(ctx, ctx.items.filter((i) => ["workflow", "preset"].includes(i.meta.kind)).flatMap((i) => checkRecipe({ meta: obj(i.meta), body: i.body ?? "" }, known).map((f) => ({ ...f, id: i.id }))));
  }
  return ran.get(ctx);
}

export const RECIPE_RULES = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => `CK-${100 + i}`).map((rule) => [rule, (ctx) => arr(recipeFindings(ctx)).filter((f) => f.rule === rule).map((f) => [f.id, f.message])]),
);
