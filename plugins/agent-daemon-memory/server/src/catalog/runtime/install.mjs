// `catalog install` and `catalog uninstall`: the plan first, which writes nothing, then the writes.
// Only skill folders, agent files, templates and a parent's references are ever written; never a
// hook, a setting, a tool config or a script. Who may call the write half is gate.mjs's.
import fs from "node:fs";
import path from "node:path";
import { frontOf, isRoleCards, renderInstall } from "./files.mjs";
import { limitsTools, needSupport, projectAgents } from "./hosts.mjs";
import { CatalogDataError } from "./index.mjs";
import { LIVE_HOSTS, SCOPES, areaOf, dropRecord, fromAnchor, installState, listInstalls, nameOf, pendingFiles, pendingTail, placeOf, refFor, sameInstall, shown, writeRecord } from "./installed.mjs";
import { isRecordOf } from "./item.mjs";
import { LEDGER_MAX, MARKER, USER_KEY, catalogLedgerFile, installRows, recordInstall, rowDecision, dropInstall } from "./ledger.mjs";
import { PathRefused, below, createBelow, lstat, missingLevels, removeFolder, removeIfEmpty, removeMade, removeTree, sha256, swapFolder, writable } from "./safe-fs.mjs";
import { lookup, servedData } from "./serve.mjs";
import { logUse } from "./usage.mjs";
import { catalogWrite, markerFor, recordRows } from "./write.mjs";

/** Listed installs of both scopes together, per host: the listing is the model's to carry every turn. */
export const LISTED_MAX_CHARS = 1200;
export const LISTED_MAX = 6;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export class CatalogRefused extends Error {
  constructor(message) {
    super(message);
    this.name = "CatalogRefused";
    this.code = "CATALOG_REFUSED";
  }
}

/** An item's record, refused when its text is not the one the version lock holds. */
export function checkedRecord(index, row) {
  const record = index.item(row.id);
  if (!isRecordOf(row, record)) {
    throw new CatalogDataError(`catalog item ${row.id}: its text does not match the version lock, so nothing is written. The catalog data is damaged: run catalog doctor.`);
  }
  return record;
}

/** The ids to install: the ones named or a bundle's members but the on-demand ones, plus what each one requires. */
function expand(index, { ids, bundle, withOptional }, plan) {
  const queue = [];
  const seen = new Set();
  const onDemand = [];
  const add = (id, direct, by = null) => {
    if (seen.has(id)) return;
    seen.add(id);
    queue.push({ id, direct, by });
  };
  if (bundle) {
    const found = servedData(index).bundles.find((b) => b.id === bundle);
    if (!found) plan.refusals.push(`no reviewed bundle ${String(bundle).slice(0, 60)} (catalog list bundles)`);
    for (const m of found?.members ?? []) {
      // A member with no item ships with the product: it is skipped below, like any other of those.
      if (m.on_demand && index.byId.has(m.id)) onDemand.push(m.id);
      else if (m.optional && !withOptional) plan.optional.push(m.id);
      else add(m.id, false);
    }
  }
  for (const id of ids) add(id, true);
  const shipped = index.data("shipped-names.json").names;
  const out = [];
  for (let i = 0; i < queue.length; i++) {
    const { id, direct, by } = queue[i];
    if (!index.byId.has(id) && Object.hasOwn(shipped, id)) {
      plan.skips.push({ id, why: "ships with the product already" });
      continue;
    }
    const found = lookup(index, id);
    if (found.refused) {
      plan.refusals.push(by ? `${by} requires ${id}: ${found.refused}` : found.refused);
      continue;
    }
    const record = checkedRecord(index, found.row);
    for (const need of record.meta.links?.requires ?? []) {
      plan.requires.push(`${id} -> ${need}`);
      add(need, false, id);
    }
    out.push({ id, direct, row: found.row, record });
  }
  // One that is named too, or that another needs, is installed after all.
  plan.onDemand = onDemand.filter((id) => !seen.has(id));
  return out;
}

/** The form an item takes on this host and scope, or { manual } / { skip } / { refuse }. */
function formOf({ row, record }, { host, scope }) {
  const { kind } = record.meta;
  if (kind === "rule") return { manual: `rule: place it yourself, \`catalog use ${row.id} --out docs/rules/${row.id}.md\`, and add "Follow docs/rules/${row.id}.md." to your instruction file.` };
  if (isRoleCards(record)) return { manual: `role cards are data, no agent file is installed: \`catalog show ${row.id} --part body\`` };
  if (kind === "agent") return scope === "project" && !projectAgents(host) ? { no: "this host loads project agents only in a trusted project: install it with --scope user" } : { form: "agent" };
  if (kind === "template") return scope === "user" ? { no: "a template is a project file: install it with --scope project" } : { form: "template" };
  if (kind === "learning" || kind === "reference") return { form: "attached" };
  return { form: "skill" };
}

/** Listed installs of one host that are on disk. */
export const listedInstalls = (installs, host) => installs.filter((i) => i.host === host && i.listed && i.form === "skill");

/** The ledger rows that count against the cap: this project's and this account's (the rest can be rebuilt). */
export const ledgerRows = (ctx) => {
  try {
    return JSON.parse(fs.readFileSync(catalogLedgerFile(ctx.root), "utf8")).items.filter((r) => [ctx.key, USER_KEY].includes(r.locator?.key)).length;
  } catch {
    return 0;
  }
};

/**
 * What `install` would do; writes nothing. `req`: { ids, bundle, scope, host, as, listed,
 * withOptional, allowExperimental }.
 */
export function planInstall(ctx, req) {
  const { ids = [], bundle = null, scope = "project", host = "claude-code", as = null, listed = false, withOptional = false, allowExperimental = false } = req;
  const plan = { ids, bundle, scope, host, actions: [], skips: [], manual: [], refusals: [], notes: [], optional: [], onDemand: [], requires: [], listed: { added: 0, total: 0, count: 0 } };
  if (!LIVE_HOSTS.includes(host)) plan.refusals.push(`installs go to ${LIVE_HOSTS.join(" or ")}, not ${String(host).slice(0, 40)}`);
  if (!SCOPES.includes(scope)) plan.refusals.push("--scope is project or user");
  if (scope === "project" && !ctx.projectDir) plan.refusals.push("this is not a project folder (the home folder's skills are the user scope): use --scope user");
  if (!ids.length && !bundle) plan.refusals.push("name an item, or --bundle <id>");
  if (as !== null && (ids.length !== 1 || bundle)) plan.refusals.push("--as renames one item");
  else if (as !== null && (!NAME.test(as) || as.startsWith("catalog-") || Object.hasOwn(ctx.index.data("shipped-names.json").names, as))) plan.refusals.push(`${String(as).slice(0, 40)} is a taken or unusable name: pick another for --as`);
  if (plan.refusals.length) return plan;

  const installs = listInstalls(ctx);
  const key = scope === "user" ? USER_KEY : ctx.key;
  const have = (form, name) => installs.find((i) => i.host === host && i.scope === scope && i.form === form && nameOf(i) === name);
  const items = expand(ctx.index, { ids, bundle, withOptional }, plan);
  const there = installs.filter((i) => i.host === host && i.scope === scope && !i.derives && installState(ctx, i).state !== "missing").map((i) => i.id);
  plan.onDemand = plan.onDemand.filter((id) => !there.includes(id));
  // Parents first: a lesson or a reference goes into the folder of one of them.
  items.sort((a, b) => Number(["learning", "reference"].includes(a.record.meta.kind)) - Number(["learning", "reference"].includes(b.record.meta.kind)));

  const skills = new Map(installs.filter((i) => i.host === host && i.form === "skill" && !i.derives).map((i) => [i.id, i.as]));
  const planned = [];
  for (const item of items) {
    const { id, direct, row, record } = item;
    const { meta } = record;
    const no = (why) => plan.refusals.push(`${id}: ${why}`);
    if (row.tier === "experimental" && !allowExperimental) {
      // Named by the user: say no. One of a bundle's items: the others are still what the user asked for.
      if (direct || !bundle) no("it is experimental: add --allow-experimental to take it");
      else plan.skips.push({ id, why: "it is experimental (--allow-experimental takes it too)" });
      continue;
    }
    const lacking = (meta.needs ?? []).filter((n) => needSupport(host, n) === "unverified");
    if (lacking.length) {
      no(`not available on this host: ${lacking.join(", ")}`);
      continue;
    }
    let got = formOf(item, { host, scope });
    if (got.manual) {
      plan.manual.push({ id, why: got.manual });
      continue;
    }
    if (got.no) {
      if (direct) no(got.no);
      else plan.skips.push({ id, why: got.no });
      continue;
    }
    let { form } = got;
    let parent = null;
    if (form === "attached") {
      parent = planned.find((p) => p.form === "skill" && p.id === meta.parent)?.as ?? installs.find((i) => i.host === host && i.scope === scope && i.form === "skill" && i.id === meta.parent && !i.derives)?.as ?? null;
      if (!parent) form = meta.kind === "learning" ? "outbox" : "skill";
    }
    const name = direct && as !== null ? as : id;
    if (as !== null && direct && form !== "skill" && form !== "agent") {
      no("--as renames a skill or an agent");
      continue;
    }
    const old = have(form, form === "skill" || form === "agent" ? name : id);
    if (old && (old.id !== id || old.derives)) {
      no(`${old.derives ? `your adapted copy of ${old.id}` : old.id} is installed as ${name}: use --as <name>`);
      continue;
    }
    if (old && installState(ctx, old).state !== "missing") {
      const now = installState(ctx, old).state;
      const behind = now === "newer" ? `installed v${old.version} is newer than this catalog (v${row.version}): update the program` : now === "behind" || now === "both" ? `installed v${old.version}: catalog update brings v${row.version}` : null;
      plan.skips.push({ id, why: behind ?? "already installed" });
      continue;
    }
    const place = placeOf(ctx, { form, host, scope });
    const isListed = listed && form === "skill" && meta.kind === "skill" && ["core", "curated"].includes(row.tier);
    if (listed && direct && !isListed) {
      no("--listed is for a core or curated skill");
      continue;
    }
    let fileName = name;
    try {
      if (form === "attached") {
        const taken = (n) => planned.some((p) => p.parent === parent && p.as === n) || lstat(below(place.anchor, fromAnchor(place, `${parent}/references/${n}.md`)).file);
        fileName = meta.kind === "learning" ? (taken("learnings") ? `learnings-${id}` : "learnings") : id;
        if (taken(fileName)) {
          no(`${parent}/references/${fileName}.md exists and is not the catalog's`);
          continue;
        }
      }
      if (form === "skill") skills.set(id, name);
      const files = renderInstall(item, { form, host, as: fileName, listed: isListed, parent, key: key ?? "this-project", refForItem: refFor(host, skills) });
      const targets = files.map((f) => ({ ...f, at: below(place.anchor, fromAnchor(place, f.path)) }));
      if (form === "skill") {
        const folder = below(place.anchor, fromAnchor(place, name));
        if (folder.stat) {
          no(`${shown(ctx, scope, folder.file)} exists and is not the catalog's: use --as <name>`);
          continue;
        }
      } else if (targets[0].at.stat) {
        if (form === "agent") no(`${shown(ctx, scope, targets[0].at.file)} exists and is not the catalog's: use --as <name>`);
        else plan.skips.push({ id, why: `${shown(ctx, scope, targets[0].at.file)} exists, it is yours` });
        continue;
      }
      if (planned.some((p) => p.form === form && nameOf(p) === (form === "skill" || form === "agent" ? name : id))) {
        no(`two items would be installed as ${name}`);
        continue;
      }
      const spot = form === "skill" ? path.join(place.dir, name) : targets[0].at.file;
      if (!writable(path.dirname(spot))) {
        no(`${shown(ctx, scope, path.dirname(spot))} is not writable`);
        continue;
      }
      planned.push({
        id, as: fileName, version: row.version, sha: row.sha, kind: meta.kind, tier: row.tier, host, scope, key, form, parent,
        listed: isListed, chars: isListed ? meta.description.length : 0, files, spot, meta, tools: frontOf(record.body).tools ?? null,
      });
    } catch (e) {
      if (!(e instanceof PathRefused)) throw e;
      no(e.message);
    }
  }
  plan.actions = planned;

  const already = listedInstalls(installs, host);
  plan.listed = {
    added: planned.reduce((n, p) => n + p.chars, 0),
    total: [...already, ...planned].reduce((n, p) => n + (p.listed ? p.chars : 0), 0),
    count: already.length + planned.filter((p) => p.listed).length,
  };
  if (plan.listed.added && (plan.listed.total > LISTED_MAX_CHARS || plan.listed.count > LISTED_MAX)) {
    const demote = [...already].sort((a, b) => b.chars - a.chars)[0];
    plan.refusals.push(`listed budget: ${plan.listed.total} of ${LISTED_MAX_CHARS} characters and ${plan.listed.count} of ${LISTED_MAX} entries, both scopes together. Install without --listed${demote ? `, or demote ${demote.as} (catalog uninstall ${demote.as} --scope ${demote.scope} --host ${demote.host}, then install it without --listed)` : ""}.`);
  }
  const rows = ledgerRows(ctx) + planned.reduce((n, p) => n + 1 + p.files.length, 0);
  if (rows > LEDGER_MAX) plan.refusals.push(`the catalog ledger holds at most ${LEDGER_MAX} entries (this would be ${rows}): uninstall items first`);
  notes(ctx, plan);
  return plan;
}

/** Things to know that do not stop the install. */
function notes(ctx, plan) {
  const { host, scope } = plan;
  for (const p of plan.actions) {
    if (p.form === "agent" && p.tools && !limitsTools(host)) plan.notes.push(`${p.id}: this host does not limit tools; the file says which to use`);
    if (p.meta.replaced_by) plan.notes.push(`${p.id} is ${p.meta.status}: ${p.meta.replaced_by} replaces it`);
    if (p.form !== "skill") continue;
    for (const other of SCOPES.flatMap((s) => LIVE_HOSTS.map((h) => ({ h, s })))) {
      if (other.h === host && other.s === scope) continue;
      const place = placeOf(ctx, { form: "skill", host: other.h, scope: other.s });
      const dir = place && path.join(place.dir, p.as);
      if (dir && fs.existsSync(dir)) plan.notes.push(`${p.as} is also in ${shown(ctx, other.s, dir)}: a host that reads both lists it twice`);
    }
  }
}

const kb = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);

export function planLines(ctx, plan) {
  const head = `catalog plan ${plan.bundle ? `--bundle ${plan.bundle}` : ""}${plan.ids.join(" ")} --scope ${plan.scope}${plan.host === "claude-code" ? "" : ` --host ${plan.host}`}`;
  const out = [head.replace("  ", " ")];
  for (const p of plan.actions) {
    if (p.form === "skill") {
      const main = p.files.find((f) => f.path.endsWith("/SKILL.md"));
      const refs = p.files.filter((f) => f.path.startsWith(`${p.as}/references/`));
      const more = refs.length ? ` + references/ (${refs.length} file${refs.length === 1 ? "" : "s"}, ${kb(refs.reduce((n, f) => n + f.text.length, 0))})` : "";
      out.push(`  write ${shown(ctx, p.scope, path.join(p.spot, "SKILL.md"))} (${kb(main.text.length)})${more}  ${p.listed ? "listed" : "typed"}`);
    } else if (p.form === "outbox") out.push(`  write a lessons file for review: ${p.id} (its skill ${p.meta.parent ?? "-"} is not installed)`);
    else out.push(`  write ${shown(ctx, p.scope, p.spot)} (${kb(p.files[0].text.length)})`);
  }
  if (!plan.actions.length) out.push("  nothing to write");
  for (const s of plan.skips) out.push(`  skip ${s.id}: ${s.why}`);
  for (const m of plan.manual) out.push(`  ${m.id}: ${m.why}`);
  if (plan.optional.length) out.push(`  optional (add --with-optional): ${plan.optional.join(", ")}`);
  if (plan.onDemand.length) out.push(`  on demand, not installed with the bundle: ${plan.onDemand.join(", ")} (catalog install <id> adds one)`);
  const suggests = [...new Set(plan.actions.flatMap((p) => ["pairs_with", "next", "learnings", "templates", "agents"].flatMap((k) => p.meta.links?.[k] ?? [])))].filter((id) => !plan.actions.some((p) => p.id === id));
  out.push(`  requires: ${plan.requires.join(", ") || "none"}${suggests.length ? ` | suggests: ${suggests.join(", ")}` : ""}`);
  out.push(`  listing: +${plan.listed.added} characters; project and user listed total ${plan.listed.total} of ${LISTED_MAX_CHARS}`);
  for (const n of plan.notes) out.push(`  note: ${n}`);
  out.push(...(plan.refusals.length ? plan.refusals.map((r) => `  refused: ${r}`) : ["  conflicts: none"]));
  if (plan.actions.length) {
    out.push(`  licence: ${[...new Set(plan.actions.map((p) => `${p.meta.provenance.license} ${p.meta.provenance.origin}`))].join(", ")}`);
    const needs = [...new Set(plan.actions.flatMap((p) => p.meta.needs ?? []))];
    out.push(`  needs: ${needs.map((n) => (needSupport(plan.host, n) === "yes" ? n : `${n} (${needSupport(plan.host, n)}: check it here)`)).join(", ") || "none"}`);
    // Without them uninstall takes the name out of every scope and host.
    out.push(`  rollback: catalog uninstall ${plan.actions.map((p) => nameOf(p)).join(" ")} --scope ${plan.scope} --host ${plan.host}`);
  }
  return out;
}

/** One item written, its record first. `by` says who wrote it when that was not an install verb. */
export function writeInstall(ctx, action, step, by = null) {
  const place = placeOf(ctx, action);
  const spot = action.form === "skill" ? path.join(place.dir, action.as) : path.join(place.dir, ...action.files[0].path.split("/"));
  const record = {
    schema: 1, id: action.id, as: action.as, version: action.version, sha: action.sha, kind: action.kind, host: action.host, scope: action.scope, key: action.key, form: action.form,
    ...(action.scope === "user" ? { dir: place.dir } : {}), ...(action.parent ? { parentAs: action.parent } : {}), ...(by ? { by } : {}), listed: action.listed, chars: action.chars,
    ...(action.derives ? { derives: action.derives, drafted: action.drafted === true } : {}),
    made: missingLevels(action.form === "skill" ? place.dir : path.dirname(spot)), installedAt: new Date().toISOString(), files: action.files.map((f) => ({ path: f.path, sha256: sha256(f.text) })),
  };
  writeRecord(ctx, record, action.files); // the base copy first: a stopped run is then still known
  try {
    if (action.form === "skill") {
      below(place.anchor, fromAnchor(place, action.as)); // no link on the way
      const files = new Map(action.files.map((f) => [f.path.slice(action.as.length + 1), f.text]));
      files.set(MARKER, markerFor(record));
      swapFolder(place.dir, action.as, { files }, { step });
    } else for (const f of action.files) createBelow(place.anchor, fromAnchor(place, f.path), f.text);
  } catch (e) {
    dropRecord(ctx, record);
    throw e;
  }
  return record;
}

/** Plan again under the lock and write it. -> the plan, with `done` true when it was written. */
export async function applyInstall(ctx, req, { step } = {}) {
  // Rules and role cards are the user's to place: a plan with nothing to write takes no lock and leaves no state.
  const first = planInstall(ctx, req);
  if (!first.refusals.length && !first.actions.length && !first.skips.length) return { ...first, done: true };
  return catalogWrite(ctx, (ledger) => {
    const plan = planInstall(ctx, req);
    if (plan.scope === "project" && !ctx.key) plan.refusals.push("this folder could not be registered as a project");
    if (plan.refusals.length) return plan;
    for (const action of plan.actions) {
      // A record of an install whose files are gone gives way to the new one.
      for (const old of listInstalls(ctx).filter((i) => sameInstall(i, action) && !i.untracked)) dropRecord(ctx, old);
      recordRows(ctx, ledger, writeInstall(ctx, action, step));
      logUse(ctx.index, { e: "install", id: action.id }, { cwd: ctx.projectDir, env: ctx.env });
    }
    return { ...plan, done: true };
  });
}

/* ---- uninstall ---- */

/** Files of an installed folder that the install did not write. */
function extras(folder, install) {
  const own = new Set([MARKER, ...install.files.map((f) => f.path.slice(install.as.length + 1))]);
  const out = [];
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = `${prefix}${e.name}`;
      if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}/`);
      else if (!own.has(rel)) out.push(rel);
    }
  };
  if (lstat(folder)?.isDirectory()) walk(folder, "");
  return out;
}

/** Per file of an install: remove while it is still the bytes written, else keep. */
function decide(ctx, install) {
  const place = placeOf(ctx, install);
  const at = { host: install.host, scope: install.scope, key: install.key, area: areaOf(install.form), name: nameOf(install), dir: place.dir };
  const ledger = { items: [] };
  recordInstall(ledger, { ...at, dir: place.dir, item: { id: install.id, version: install.version, sha: install.sha }, files: install.files });
  const out = { remove: [], keep: [] };
  for (const row of installRows(ledger, at).files) {
    const d = rowDecision(row, { base: place.anchor, dir: place.dir });
    if (d.action === "remove") out.remove.push(row.locator.path);
    else if (d.action === "keep") out.keep.push({ path: row.locator.path, why: d.why });
  }
  return out;
}

export function planUninstall(ctx, { ids = [], all = false, scope = null, host = null }) {
  const installs = listInstalls(ctx).filter((i) => (!scope || i.scope === scope) && (!host || i.host === host));
  // An adapted copy answers to its own name only: the base's id never takes it along.
  const named = (i) => ids.includes(i.as) || (!i.derives && ids.includes(i.id));
  const picked = all ? installs : installs.filter(named);
  // What was put inside a folder goes with it.
  for (const i of installs) {
    if (i.form === "attached" && !picked.includes(i) && picked.some((p) => p.form === "skill" && p.host === i.host && p.scope === i.scope && p.as === i.parentAs)) picked.push(i);
  }
  const refusals = ids.filter((id) => !installs.some((i) => i.as === id || (!i.derives && i.id === id))).map((id) => {
    const copy = installs.find((i) => i.derives && i.id === id);
    return `${String(id).slice(0, 60)} is not installed ${copy ? `(your adapted copy is ${copy.as}: catalog uninstall ${copy.as})` : "(catalog status)"}`;
  });
  // Attached files first; the install that made the shared folders goes last, so they can go too.
  picked.sort((a, b) => Number(b.form === "attached") - Number(a.form === "attached") || (a.made ?? 0) - (b.made ?? 0));
  const actions = picked.map((install) => {
    const place = placeOf(ctx, install);
    const spot = install.form === "skill" ? path.join(place.dir, install.as) : path.join(place.dir, ...(install.files[0]?.path ?? install.as).split("/"));
    if (install.untracked) return { install, spot, remove: [], keep: [{ path: install.as, why: "there is no base copy of it on this machine: delete it by hand" }], extras: [], untracked: true };
    // The user's own words are never removed, edited since or not.
    if (install.drafted) return { install, spot, remove: [], keep: install.files.map((f) => ({ path: f.path, why: "made from your own draft" })), extras: [] };
    try {
      return { install, spot, ...decide(ctx, install), extras: install.form === "skill" ? extras(spot, install) : [] };
    } catch (e) {
      return { install, spot, remove: [], keep: [{ path: install.as, why: e.message }], extras: [], blocked: true };
    }
  });
  // A lesson or reference removed in this run is not a file the user added to its parent's folder.
  const going = new Set(actions.flatMap((a) => a.remove.map((rel) => path.join(placeOf(ctx, a.install).dir, ...rel.split("/")))));
  for (const a of actions) a.extras = a.extras.filter((rel) => !going.has(path.join(a.spot, ...rel.split("/"))));
  return { actions, refusals };
}

export function uninstallLines(ctx, plan, { done = false } = {}) {
  const out = [done ? "catalog uninstall" : "catalog uninstall (plan)"];
  // Kept by its own action, so it is not listed again under the folder that holds it.
  const kept = new Set(plan.actions.filter((a) => !a.untracked && !a.blocked).flatMap((a) => a.keep.map((k) => path.join(placeOf(ctx, a.install).dir, ...k.path.split("/")))));
  for (const a of plan.actions) {
    const where = shown(ctx, a.install.scope, a.spot);
    if (a.remove.length) out.push(`  ${done ? "removed" : "remove"} ${where} (${a.remove.length} file${a.remove.length === 1 ? "" : "s"})`);
    for (const k of a.keep) out.push(`  ${done ? "kept" : "keep"} ${a.untracked || a.blocked ? where : k.path}: ${k.why}${a.untracked || a.blocked ? "" : "; it is yours now"}`);
    const left = a.extras.filter((rel) => !kept.has(path.join(a.spot, ...rel.split("/"))));
    const theirs = left.filter((rel) => rel.endsWith(".catalog-new"));
    const own = left.filter((rel) => !theirs.includes(rel));
    if (own.length) out.push(`  left in ${where}: ${own.join(", ")} (not written by the catalog)`);
    if (theirs.length) out.push(`  left in ${where}: ${theirs.join(", ")} (the catalog's text from a merge conflict: delete it when you are done)`);
  }
  for (const r of plan.refusals) out.push(`  refused: ${r}`);
  if (!plan.actions.length && !plan.refusals.length) out.push("  nothing is installed here");
  return out;
}

function removeInstall(ctx, action, step) {
  const { install, spot, remove, keep } = action;
  const place = placeOf(ctx, install);
  const drop = (rel) => {
    const { file, stat } = below(place.anchor, fromAnchor(place, rel));
    if (stat?.isFile()) fs.rmSync(file);
  };
  if (install.form === "skill") {
    below(place.anchor, fromAnchor(place, install.as));
    if (!keep.length && !action.extras.length) removeFolder(place.dir, install.as, { step });
    else {
      // What stays is the user's own: without the marker it is no longer tracked.
      for (const rel of remove) drop(rel);
      drop(`${install.as}/${MARKER}`);
      for (const sub of ["references", "agents"]) removeIfEmpty(path.join(spot, sub));
      removeIfEmpty(spot);
    }
    removeMade(place.dir, install.made ?? 0);
  } else {
    for (const rel of remove) {
      drop(rel);
      removeMade(path.dirname(path.join(place.dir, ...rel.split("/"))), install.made ?? 0);
    }
  }
}

export async function applyUninstall(ctx, req, { step } = {}) {
  return catalogWrite(ctx, (ledger) => {
    const plan = planUninstall(ctx, req);
    for (const action of plan.actions) {
      const { install } = action;
      if (action.untracked || action.blocked) continue;
      removeInstall(ctx, action, step);
      for (const record of [install, ...(install.stale ?? [])]) dropRecord(ctx, record);
      dropInstall(ledger, { host: install.host, scope: install.scope, key: install.key, area: areaOf(install.form), name: nameOf(install), dir: placeOf(ctx, install).dir });
      // Only its own: another config folder's installs are not listed here and keep theirs.
      for (const p of pendingFiles(ctx)) if (p.id === install.id && p.key === install.key && p.tail === pendingTail(install)) removeTree(p.file);
    }
    return { ...plan, done: true };
  });
}
