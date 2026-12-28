// `catalog update` and `catalog pin | unpin`. Three texts decide an update: the base copy (as
// installed), the file now, and what this catalog renders. A file the user changed is never written
// over: theirs waits beside ad's state, or is merged only when asked and only when it is clean.
import path from "node:path";
import { renderInstall } from "./files.mjs";
import { LIVE_HOSTS, baseText, dropRecord, fromAnchor, installState, listInstalls, liveText, pendingFiles, pendingTail, placeOf, refFor, shown, writeRecord } from "./installed.mjs";
import { LISTED_MAX, LISTED_MAX_CHARS, checkedRecord, listedInstalls } from "./install.mjs";
import { MARKER } from "./ledger.mjs";
import { merge3 } from "./merge3.mjs";
import { below, removeTree, sha256, swapFolder, writeBelow } from "./safe-fs.mjs";
import { catalogWrite, markerFor, recordRows } from "./write.mjs";

export const pendingRel = (install, version) => `memory/catalog-pending/${install.key}/${install.id}-v${version}${pendingTail(install)}.md`;

const select = (ctx, { ids = [], scope = null, host = null }) => {
  const installs = listInstalls(ctx).filter((i) => (!scope || i.scope === scope) && (!host || i.host === host) && LIVE_HOSTS.includes(i.host));
  const refusals = ids.filter((id) => !installs.some((i) => i.id === id || i.as === id)).map((id) => `${String(id).slice(0, 60)} is not installed (catalog status)`);
  return { all: installs, installs: ids.length ? installs.filter((i) => ids.includes(i.id) || ids.includes(i.as)) : installs, refusals };
};

/** The record and files an install would have at this catalog's version. */
function nextOf(ctx, install, row, all, notes) {
  const record = checkedRecord(ctx.index, row);
  let listed = install.listed === true;
  const others = listedInstalls(all, install.host).filter((i) => i !== install);
  const chars = record.meta.description?.length ?? 0;
  if (listed && (others.reduce((n, i) => n + i.chars, 0) + chars > LISTED_MAX_CHARS || others.length + 1 > LISTED_MAX)) {
    listed = false;
    notes.push(`${install.id}: its new description passes the listed budget, so it becomes typed`);
  }
  const skills = new Map(all.filter((i) => i.host === install.host && i.form === "skill").map((i) => [i.id, i.as]));
  const files = renderInstall({ row, record }, { form: install.form, host: install.host, as: install.as, listed, parent: install.parentAs, key: install.key, refForItem: refFor(install.host, skills) });
  const { stale, adopted, untracked, byMarker, ...kept } = install;
  return {
    files,
    meta: record.meta,
    record: { ...kept, ...(install.derives ? { derives: `${row.id}@${row.version}` } : {}), version: row.version, sha: row.sha, listed, chars: listed ? chars : 0, installedAt: new Date().toISOString(), files: files.map((f) => ({ path: f.path, sha256: sha256(f.text) })) },
  };
}

/** Paths the new version ships where the folder already holds something this install never wrote. */
function takenPaths(ctx, install, next) {
  const place = placeOf(ctx, install);
  return next.files.filter((f) => !install.files.some((o) => o.path === f.path) && ![null, f.text].includes(liveText(place, f.path))).map((f) => f.path);
}

/** -> { writes: Map, deletes, conflicts: [{ path, theirs }], kept } of a three-way merge. */
function mergeFiles(ctx, install, next) {
  const place = placeOf(ctx, install);
  const theirs = new Map(next.files.map((f) => [f.path, f.text]));
  const out = { writes: new Map(), deletes: [], conflicts: [], kept: [] };
  for (const rel of new Set([...install.files.map((f) => f.path), ...theirs.keys()])) {
    const known = install.files.some((f) => f.path === rel);
    const base = known ? (install.adopted?.find((f) => f.path === rel)?.text ?? baseText(ctx, install, rel)) : null;
    const mine = liveText(place, rel);
    const their = theirs.get(rel) ?? null;
    if (mine === their) continue;
    if (their === null) {
      if (mine !== null && mine === base) out.deletes.push(rel);
      else if (mine !== null) out.kept.push(rel);
    } else if (!known) {
      if (mine === null) out.writes.set(rel, their);
      else out.conflicts.push({ path: rel, theirs: their });
    } else if (mine === null || base === null) {
      if (their !== base) out.conflicts.push({ path: rel, theirs: their });
    } else if (mine === base) out.writes.set(rel, their);
    else if (their !== base) {
      const merged = merge3(base, mine, their);
      if (merged.ok) out.writes.set(rel, merged.text);
      else out.conflicts.push({ path: rel, theirs: their, reason: merged.reason });
    }
  }
  return out;
}

const why = (install, state) =>
  ({
    current: `current v${install.version}`,
    newer: `v${install.version} is newer than this program's catalog (v${state.latest}): update the program`,
    edited: "yours differs, theirs unchanged",
    missing: "removed by hand: `catalog uninstall` forgets it, `catalog install` puts it back",
    retired: "retired: the copy is yours now; `catalog uninstall` removes it if unchanged",
    removed: "no longer in the catalog: the copy is yours now",
  })[state.state] ?? state.why;

/** What `update` would do; writes nothing. */
export function planUpdate(ctx, req = {}) {
  const { keepMine = false, merge = false } = req;
  const { all, installs, refusals } = select(ctx, req);
  const plan = { actions: [], notes: [], refusals };
  for (const install of installs) {
    const state = installState(ctx, install);
    const action = { install, state: state.state, what: "nothing", line: null };
    plan.actions.push(action);
    const changed = state.row && state.state !== "newer" && state.row.sha !== install.sha;
    if (install.pinned) action.line = `pinned at v${install.version}${changed ? ` (v${state.latest} is out; catalog unpin ${install.id} to take it)` : ""}`;
    else if (install.form === "template") action.line = changed ? `a template is yours once written (v${state.latest} is in the catalog)` : why(install, state) ?? "yours";
    else if (state.state === "renamed") action.line = `renamed to ${state.to}: uninstall it, then install ${state.to}`;
    // An adapted copy is never replaced or merged into: the new text waits, or is marked seen.
    else if (install.derives && (state.state === "behind" || state.state === "both")) action.what = keepMine ? "keep" : "pending";
    else if (state.state === "behind" || state.state === "both") action.what = state.state === "behind" ? "replace" : keepMine ? "keep" : merge ? "merge" : "pending";
    else if (state.state === "untracked" && changed) action.what = "pending";
    else if (state.state === "untracked") action.line = "no base copy on this machine, so it is left as it is";
    else action.line = why(install, state);
    if (state.row && state.row.status !== "accepted" && state.row.status !== "retired") {
      plan.notes.push(`${install.id} is ${state.row.status}${state.row.replaced_by ? `: ${state.row.replaced_by} replaces it` : ""}`);
    }
    if (action.what === "nothing") continue;
    try {
      action.next = nextOf(ctx, install, state.row, all, plan.notes);
      // Such a path is the user's text as much as an edit is, so it is never just replaced.
      const taken = install.untracked || install.derives ? [] : takenPaths(ctx, install, action.next);
      if (taken.length) action.taken = taken;
      if (taken.length && action.what === "replace") action.what = keepMine ? "keep" : merge ? "merge" : "pending";
      if (action.what === "merge") action.merge = mergeFiles(ctx, install, action.next);
    } catch (e) {
      if (e.name !== "PathRefused") throw e;
      Object.assign(action, { what: "nothing", line: e.message });
      continue;
    }
    action.changes = (action.next.meta.changes ?? []).filter((c) => c.v > install.version).map((c) => `v${c.v}: ${c.note}`);
  }
  return plan;
}

const spotOf = (ctx, install) => {
  const place = placeOf(ctx, install);
  return install.form === "skill" ? path.join(place.dir, install.as) : path.join(place.dir, ...(install.files[0]?.path ?? install.as).split("/"));
};

export function updateLines(ctx, plan, { done = false } = {}) {
  const out = [done ? "catalog update" : "catalog update (plan)"];
  for (const a of plan.actions) {
    const { install } = a;
    const head = `  ${install.as}${install.as === install.id ? "" : ` (${install.id})`} [${install.scope}, ${install.host}]`;
    const to = a.next ? `v${install.version} -> v${a.next.record.version}` : "";
    const at = shown(ctx, install.scope, spotOf(ctx, install));
    if (a.what === "nothing") out.push(`${head}: ${a.line}`);
    else if (a.what === "replace") out.push(`${head}: ${done ? "replaced" : "replace"} ${at}, ${to}`);
    else if (a.what === "keep") out.push(`${head}: keep yours at ${at} and mark ${to} reviewed`);
    else if (a.what === "merge" && !a.merge.conflicts.length) out.push(`${head}: ${done ? "merged" : "merge"} into ${at}, ${to}`);
    else {
      if (a.what === "merge") out.push(`${head}: conflict in ${a.merge.conflicts.map((c) => c.path).join(", ")}: theirs ${done ? "is" : "goes"} beside it as .catalog-new, yours is untouched`);
      const because = a.taken ? `${a.taken.join(", ")} ${a.taken.length > 1 ? "are" : "is"} already there and not from this install` : install.derives ? "an adapted copy, and the catalog's text changed" : "you changed it and so did the catalog";
      out.push(`${head}: ${because} (${to}): the new text ${done ? "is" : "goes"} in ${shown(ctx, "user", path.join(ctx.root, ...pendingRel(install, a.next.record.version).split("/")))}; yours is kept`);
    }
    for (const c of a.changes ?? []) out.push(`    ${c}`);
  }
  for (const n of plan.notes) out.push(`  note: ${n}`);
  for (const r of plan.refusals) out.push(`  refused: ${r}`);
  if (!plan.actions.length && !plan.refusals.length) out.push("  nothing is installed here");
  return out;
}

const writes = (a) => a.what !== "nothing";
export const hasWrites = (plan) => plan.actions.some(writes);

function writePending(ctx, install, next) {
  const head = [
    `catalog update: ${install.id} v${install.version} -> v${next.record.version} (${install.host}, ${install.scope} scope)`,
    `Yours is kept at ${shown(ctx, install.scope, spotOf(ctx, install))}. This is the catalog's new text.`,
    `Merge what you want of it by hand or with a skill-update proposal, then: catalog update ${install.id} --keep-mine`,
  ];
  const text = [...head, ...next.files.flatMap((f) => ["", `--- ${f.path} ---`, f.text])].join("\n");
  writeBelow(ctx.root, pendingRel(install, next.record.version), `${text.replace(/\n+$/, "")}\n`);
}

/** Put the new record beside the change, make it, then forget the old one. */
function commit(ctx, ledger, install, next, { files, remove = [] }, step) {
  const place = placeOf(ctx, install);
  writeRecord(ctx, next.record, next.files);
  if (install.form === "skill") {
    below(place.anchor, fromAnchor(place, install.as)); // no link on the way
    const inside = (rel) => rel.slice(install.as.length + 1);
    const map = new Map([...files].map(([rel, text]) => [inside(rel), text]));
    map.set(MARKER, markerFor(next.record));
    swapFolder(place.dir, install.as, { files: map, remove: remove.map(inside) }, { step });
  } else {
    for (const [rel, text] of files) writeBelow(place.anchor, fromAnchor(place, rel), text);
  }
  for (const old of [install, ...(install.stale ?? [])]) if (old.version !== next.record.version) dropRecord(ctx, old);
  recordRows(ctx, ledger, next.record);
  for (const p of pendingFiles(ctx)) if (p.id === install.id && p.key === install.key && p.tail === pendingTail(install)) removeTree(p.file);
}

export async function applyUpdate(ctx, req = {}, { step } = {}) {
  return catalogWrite(ctx, (ledger) => {
    const plan = planUpdate(ctx, req);
    for (const a of plan.actions.filter(writes)) {
      const { install, next } = a;
      const place = placeOf(ctx, install);
      if (a.what === "replace") {
        const gone = install.files.map((f) => f.path).filter((p) => !next.files.some((f) => f.path === p));
        commit(ctx, ledger, install, next, { files: new Map(next.files.map((f) => [f.path, f.text])), remove: gone }, step);
      } else if (a.what === "keep") commit(ctx, ledger, install, next, { files: new Map() }, step);
      else if (a.what === "merge" && !a.merge.conflicts.length) commit(ctx, ledger, install, next, { files: a.merge.writes, remove: a.merge.deletes }, step);
      else {
        for (const c of a.merge?.conflicts ?? []) writeBelow(place.anchor, fromAnchor(place, `${c.path}.catalog-new`), c.theirs);
        writePending(ctx, install, next);
      }
    }
    return { ...plan, done: true };
  });
}

/* ---- pin ---- */

export function planPin(ctx, { ids = [], scope = null, host = null, version = null, pin = true }) {
  const { installs, refusals } = select(ctx, { ids, scope, host });
  const plan = { actions: [], refusals: ids.length ? refusals : ["name an installed item"], pin };
  for (const install of ids.length ? installs : []) {
    if (install.untracked) plan.refusals.push(`${install.as}: there is no base copy of it on this machine, so it can't be pinned`);
    else if (version !== null && version !== install.version) plan.refusals.push(`${install.as} is at v${install.version}: only the installed version can be pinned (the catalog data holds one version)`);
    else plan.actions.push({ install });
  }
  return plan;
}

export const pinLines = (plan, { done = false } = {}) => [
  ...plan.actions.map(({ install }) => `catalog ${plan.pin ? "pin" : "unpin"}: ${install.as} [${install.scope}, ${install.host}] v${install.version} ${done ? "" : "would be "}${plan.pin ? "pinned (update skips it)" : "not pinned"}`),
  ...plan.refusals.map((r) => `  refused: ${r}`),
];

export async function applyPin(ctx, req) {
  return catalogWrite(ctx, (ledger) => {
    const plan = planPin(ctx, req);
    if (plan.refusals.length) return plan;
    for (const { install } of plan.actions) {
      const { stale, adopted, untracked, ...record } = install;
      record.pinned = plan.pin;
      writeRecord(ctx, record, adopted);
      recordRows(ctx, ledger, record);
    }
    return { ...plan, done: true };
  });
}
