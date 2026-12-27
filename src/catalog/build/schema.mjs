// The closed shapes of meta.json, bundles/<id>.json, renames.json and planned.json: an unknown key at any depth is
// an error. Shape only: what needs the whole tree (links, vocabulary, text) is checked elsewhere.
// A finding is { rule, message }; `rule` is the check id the catalog's rule list gives it.
import { NEEDS } from "../runtime/hosts.mjs";
import { UNPACKED_MAX } from "../runtime/packed.mjs";

export const KINDS = Object.freeze(["skill", "workflow", "preset", "agent", "template", "learning", "rule", "reference"]);
export const SKILL_LIKE = Object.freeze(["skill", "workflow", "preset", "agent"]);
export const ATTACHABLE = Object.freeze(["learning", "reference"]);
export const TIERS = Object.freeze(["core", "curated", "experimental"]);
export const STATUSES = Object.freeze(["proposed", "accepted", "deprecated", "superseded", "retired"]);
export const STATUS_REASONS = Object.freeze(["superseded", "merged", "renamed", "stale-unverified", "harmful-eval", "zero-use-and-covered", "upstream-gone", "unsafe", "licence", "leak", "wrong"]);
const REPLACED_REASONS = ["superseded", "merged", "renamed", "zero-use-and-covered"];
export const PHASES = Object.freeze(["define", "plan", "build", "verify", "review", "ship", "operate", "learn", "communicate"]);
export const SCOPES = Object.freeze(["generic", "stack", "field"]);
export const GATES = Object.freeze(["authorised-use", "not-advice", "consent-disclosure"]);
export const PARAMS = Object.freeze(["test command", "package manager", "default branch", "deploy target", "issue tracker"]);
export const ORIGINS = Object.freeze(["own", "merged", "adapted", "third-party"]);
export const ITEM_LICENSES = Object.freeze(["MIT", "Apache-2.0"]);
export const LINK_KEYS = Object.freeze(["requires", "pairs_with", "next", "learnings", "templates", "agents", "supersedes"]);
const DELIVERIES = Object.freeze({ skill: ["typed", "listed"], workflow: ["typed"], preset: ["typed"], agent: ["typed"] });
export const deliveriesOf = (kind) => DELIVERIES[kind] ?? ["reference"];

export const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const isId = (s) => typeof s === "string" && s.length >= 3 && s.length <= 40 && ID_RE.test(s) && s.split("-").length <= 6;

const KB = 1024;
export const LIMITS = Object.freeze({
  itemsPerCategory: 60,
  itemsPerSub: 14,
  subsPerCategory: 9,
  categories: 24,
  items: 800,
  sourceBytes: 8 * KB * KB,
  // The whole catalog: as it lies on disk, and with its packed files unpacked.
  totalBytes: 8 * KB * KB,
  unpackedBytes: UNPACKED_MAX,
  growthBytes: 3 * KB * KB,
  files: Object.freeze({
    "catalog.json": 4 * KB,
    "rows.jsonl": 600 * KB,
    "postings.json.gz": KB * KB,
    "relations.json": 100 * KB,
    "bundles.json": 120 * KB,
    SHA256SUMS: 8 * KB,
  }),
  // The text of one shard, unpacked.
  shardBytes: 700 * KB,
  shards: 24,
  copiedBytes: 250 * KB,
  noticesBytes: 100 * KB,
});

// Each check is (value, path, add). `add(rule, message)` records one finding.
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const oneOf = (list, rule = "CK-20") => (v, at, add) => {
  if (!list.includes(v)) add(rule, `${at}: ${JSON.stringify(v)} is not one of ${list.join(", ")}`);
};
const str = (max, { re, rule = "CK-23", min = 1 } = {}) => (v, at, add) => {
  if (typeof v !== "string") return add("CK-20", `${at}: a string is needed`);
  if (v.length < min || v.length > max) add("CK-22", `${at}: ${v.length} characters (${min} to ${max})`);
  if (re && !re.test(v)) add(rule, `${at}: ${JSON.stringify(v)} has the wrong form`);
};
const format = (re, what) => (v, at, add) => {
  if (typeof v !== "string" || !re.test(v)) add("CK-23", `${at}: ${what} is needed, not ${JSON.stringify(v)}`);
};
const date = format(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "a date YYYY-MM-DD");
const semver = format(/^\d+\.\d+\.\d+$/, "a version MAJOR.MINOR.PATCH");
const id = (v, at, add) => {
  if (!isId(v)) add("CK-10", `${at}: ${JSON.stringify(v)} is not an id`);
};
const bool = (v, at, add) => typeof v !== "boolean" && add("CK-20", `${at}: true or false is needed`);
const int = (min, max = Number.MAX_SAFE_INTEGER, rule = "CK-20") => (v, at, add) => {
  if (!Number.isInteger(v) || v < min || v > max) add(rule, `${at}: a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? "" : ` to ${max}`} is needed`);
};
const num = (v, at, add) => typeof v !== "number" && add("CK-20", `${at}: a number is needed`);
const nullable = (check) => (v, at, add) => v === null || check(v, at, add);
const list = (check, { min = 0, max = Number.MAX_SAFE_INTEGER, rule = "CK-22" } = {}) => (v, at, add) => {
  if (!Array.isArray(v)) return add("CK-20", `${at}: a list is needed`);
  if (v.length < min) add(rule, `${at}: ${v.length} entries (at least ${min})`);
  if (v.length > max) add(rule, `${at}: ${v.length} entries (at most ${max})`);
  v.forEach((x, i) => check(x, `${at}[${i}]`, add));
};
/** A closed object: `fields` is every allowed key, `required` the ones that must be there. */
const object = (fields, required = []) => (v, at, add) => {
  if (!isObject(v)) return add("CK-20", `${at || "the file"}: an object is needed`);
  const name = (k) => (at ? `${at}.${k}` : k);
  for (const k of Object.keys(v)) {
    if (!Object.hasOwn(fields, k)) add("CK-20", `unknown key ${k}${at ? ` in ${at}` : ""}`);
    else fields[k](v[k], name(k), add);
  }
  for (const k of required) if (v[k] === undefined) add("CK-21", `${name(k)} is required`);
};

const ids8 = list(id, { max: 8 });
const tags = object({
  phase: list(oneOf(PHASES), { min: 1, max: 2 }),
  stack: list(str(40), { max: 6 }),
  field: list(str(40), { max: 3 }),
  scope: oneOf(SCOPES),
  form: list(str(40), { max: 3 }),
}, ["phase", "stack", "field", "scope", "form"]);
const freshness = object({
  class: oneOf(["method", "stack", "host", "legal", "learning"]),
  review_every_days: int(30, 730),
  verify_hint: str(160),
  verified_against: list(object({ what: str(40), range: str(40) }, ["what", "range"]), { max: 4 }),
  sources: list(object({ url: str(300, { re: /^https:\/\// }), facts: str(200) }, ["url", "facts"]), { max: 3 }),
}, ["class"]);
const upstream = object({
  name: str(120),
  url: str(300, { re: /^https:\/\// }),
  path: str(300),
  commit: str(40, { re: /^[0-9a-f]{40}$/ }),
  license: str(40),
  copyright: str(300),
  modified: bool,
  checked: date,
}, ["name", "url", "license", "modified"]);
const provenance = object({
  origin: oneOf(ORIGINS),
  written: oneOf(["fresh"]),
  license: oneOf(ITEM_LICENSES),
  lineage: list(str(8, { re: /^[0-9a-f]{8}$/ }), { max: 12 }),
  parents: int(1),
  derived_from: list(id),
  upstream: list(upstream),
  ideas_only: nullable(oneOf(["unverified", "unknown-origin"])),
  reviewed_on: date,
  note: str(200),
}, ["origin", "written", "license"]);

const META = {
  schema: oneOf([1]),
  id,
  kind: oneOf(KINDS),
  title: str(60),
  summary: str(200),
  description: str(300),
  use_when: list(str(200), { min: 1, max: 4 }),
  not_for: list(object({ text: str(160), use: nullable(id) }, ["text", "use"]), { min: 1 }),
  category: str(40),
  sub: str(40),
  also: list(str(40), { max: 2 }),
  tier: oneOf(TIERS),
  status: oneOf(STATUSES),
  status_reason: nullable(oneOf(STATUS_REASONS)),
  status_since: nullable(date),
  retire_not_before: nullable(date),
  replaced_by: nullable(id),
  version: int(1, Number.MAX_SAFE_INTEGER, "CK-23"),
  since: nullable(semver),
  checked: date,
  freshness,
  tags,
  keywords: list(str(40, { re: /^[^A-Z]*$/, rule: "CK-22" }), { max: 12 }),
  params: list(oneOf(PARAMS, "CK-24")),
  needs: list(oneOf(NEEDS, "CK-24")),
  gate: list(oneOf(GATES, "CK-24")),
  delivery: str(20),
  paths: list(str(200), { max: 6 }),
  siblings: list(object({ id, note: str(120) }, ["id", "note"])),
  links: object(Object.fromEntries(LINK_KEYS.map((k) => [k, ids8]))),
  parent: nullable(id),
  provenance,
  snippets: list(object({
    ref: str(80),
    lang: str(20),
    lines: int(1),
    purpose: str(120),
    power: oneOf(["read-only", "writes-files"]),
    reviewed_on: date,
  }, ["ref", "lang", "lines", "purpose", "power", "reviewed_on"])),
  changes: list(object({ v: int(1), date, note: str(160) }, ["v", "date", "note"]), { min: 1, max: 5, rule: "CK-25" }),
  eval: object({ trigger: oneOf(["evals/trigger.json"]), cases: int(0), last: nullable(date), tier_reached: int(0, 3) }, ["trigger", "cases", "tier_reached"]),
};
const ALWAYS = ["schema", "id", "kind", "title", "summary", "category", "sub", "tier", "status", "version", "since", "checked", "tags", "provenance", "changes", "eval", "delivery"];

function collect(run) {
  const found = [];
  run((rule, message) => found.push({ rule, message }));
  return found;
}

/** Every string in the value, with its path. */
function strings(v, at, out = []) {
  if (typeof v === "string") out.push([at, v]);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) strings(x, at ? `${at}.${k}` : k, out);
  return out;
}

export function validateMeta(meta) {
  return collect((add) => {
    const kind = meta?.kind;
    const required = [...ALWAYS, ...(SKILL_LIKE.includes(kind) ? ["description", "use_when", "not_for"] : [])];
    object(META, required)(meta, "", add);
    if (!isObject(meta)) return;
    for (const [at, s] of strings(meta, "")) if (/[^\x20-\x7e]/.test(s)) add("CK-23", `${at}: plain ASCII only`);

    if (KINDS.includes(kind)) {
      if (typeof meta.delivery === "string" && !deliveriesOf(kind).includes(meta.delivery)) add("CK-24", `delivery: a ${kind} is ${deliveriesOf(kind).join(" or ")}, not ${meta.delivery}`);
      const max = kind === "agent" ? 150 : kind !== "skill" && SKILL_LIKE.includes(kind) ? 300 : meta.delivery === "typed" ? 300 : 200;
      // Over 300 is already reported by the field itself.
      if (typeof meta.description === "string" && meta.description.length > max && meta.description.length <= 300) add("CK-22", `description: ${meta.description.length} characters (at most ${max} here)`);
      if (meta.parent != null && !ATTACHABLE.includes(kind)) add("CK-21", `parent is only for ${ATTACHABLE.join(" and ")}`);
    }

    if (meta.since === null && meta.status !== "proposed") add("CK-21", "since is required once an item is past proposed");
    const need = (key, why) => meta[key] == null && add("CK-21", `${key} is required ${why}`);
    if (["deprecated", "superseded", "retired"].includes(meta.status)) {
      need("status_reason", `when status is ${meta.status}`);
      need("status_since", `when status is ${meta.status}`);
      if (meta.status !== "retired") need("retire_not_before", `when status is ${meta.status}`);
      if (meta.status === "superseded" || REPLACED_REASONS.includes(meta.status_reason)) need("replaced_by", "when something replaces the item");
    }
    if (meta.tags?.scope === "stack") need("freshness", "when scope is stack");
    if (Array.isArray(meta.gate) && meta.gate.includes("not-advice")) need("freshness", "under the not-advice gate");

    const last = Array.isArray(meta.changes) ? meta.changes.at(-1) : undefined;
    if (last && last.v !== meta.version) add("CK-25", `changes: the last v is ${last.v}, the version is ${meta.version}`);
  });
}

const BUNDLE = object({
  schema: oneOf([1]),
  id,
  title: str(60),
  summary: str(200),
  form: list(str(40), { max: 3 }),
  fit: object({ stack: list(str(40)), field: list(str(40)) }),
  // weights is a map of tag to weight, so its keys are data.
  detect: object({ weights: (v, at, add) => (isObject(v) ? Object.entries(v).forEach(([k, x]) => num(x, `${at}.${k}`, add)) : add("CK-20", `${at}: an object is needed`)), min: num }, ["weights", "min"]),
  members: list(object({ id, why: str(160), optional: bool, on_demand: bool }, ["id", "why"])),
  budget: object({ listed_chars: int(0) }, ["listed_chars"]),
  tier: oneOf(TIERS),
  status: oneOf(STATUSES),
  version: int(1),
  steps: list(object({ n: int(1), member: id, in: str(200), out: str(200), stop: str(200), optional: bool }, ["n", "member", "in", "out", "stop"]), { max: 12, rule: "CK-94" }),
}, ["schema", "id", "title", "summary", "form", "fit", "members", "tier", "status", "version"]);

export function validateBundle(bundle) {
  return collect((add) => {
    BUNDLE(bundle, "", add);
    if (bundle?.steps !== undefined && !bundle.form?.includes?.("journey")) add("CK-94", "steps: only a journey bundle has steps");
  });
}

const RENAME = object({ to: nullable(id), since: semver, reason: oneOf(["merged", "renamed", "retired", "withdrawn"]) }, ["to", "since", "reason"]);

export function validateRenames(renames) {
  return collect((add) => {
    if (!isObject(renames)) return add("CK-20", "renames.json: an object is needed");
    for (const [from, entry] of Object.entries(renames)) {
      id(from, "renames.json key", add);
      RENAME(entry, from, add);
    }
  });
}

// The title is read inside a sentence of another item, so it is plain words.
const PLANNED = object({ schema: oneOf([1]), items: list(object({ id, title: str(60, { re: /^[A-Za-z0-9][A-Za-z0-9 ,.:'-]*$/ }) }, ["id", "title"])) }, ["schema", "items"]);

export function validatePlanned(planned) {
  return collect((add) => {
    const say = (rule, message) => add(rule, `planned.json: ${message}`);
    PLANNED(planned, "", say);
    const ids = Array.isArray(planned?.items) ? planned.items.map((p) => p?.id) : [];
    if (ids.some((x, i) => i > 0 && !(ids[i - 1] < x))) say("CK-20", "the ids are sorted, each there once");
  });
}

/** How many items may ship although they miss their share of the trigger cases. The owner named six, so none can join them. */
const EXEMPT_MAX = 6;
const EXEMPT = object({ schema: oneOf([1]), items: list(object({ id, reason: str(300, { re: /\S/ }) }, ["id", "reason"]), { max: EXEMPT_MAX }) }, ["schema", "items"]);

/** eval-exempt.json; every finding is CK-91's, the rule of the trigger sets. */
export function validateEvalExempt(exempt) {
  return collect((add) => {
    const say = (_, message) => add("CK-91", message);
    EXEMPT(exempt, "", say);
    const ids = Array.isArray(exempt?.items) ? exempt.items.map((e) => e?.id) : [];
    if (ids.some((x, i) => i > 0 && !(ids[i - 1] < x))) say("", "the ids are sorted, each there once");
  });
}
