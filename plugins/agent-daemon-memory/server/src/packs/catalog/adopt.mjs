// What catalog-adopt does with the catalog: the plan `catalog install` prints, then the same writes, all of them or
// none. The review command is the gate, so the terminal gate of the install verb is not asked here.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { planInstall, planLines, writeInstall } from "../../catalog/runtime/install.mjs";
import { LIVE_HOSTS, SCOPES, dropRecord, installContext, listInstalls, placeOf, projectRoot, sameInstall, shown } from "../../catalog/runtime/installed.mjs";
import { installRows } from "../../catalog/runtime/ledger.mjs";
import { MARKER, readMarker } from "../../catalog/runtime/marker.mjs";
import { missingLevels, recoverStaging, removeFolder, removeMade, sha256 } from "../../catalog/runtime/safe-fs.mjs";
import { lookup, openCatalog } from "../../catalog/runtime/serve.mjs";
import { logUse } from "../../catalog/runtime/usage.mjs";
import { catalogLock, catalogWrite, recordRows, rowsAt } from "../../catalog/runtime/write.mjs";
import { command } from "../../product.mjs";
import { inside, realOrResolved } from "../../wrapup/util.mjs";
import { skillsDir } from "../../wrapup/skills.mjs";

/** Test seam (node --test only): `step(name)` runs between the renames of each folder and may throw. */
export const adoptSeam = { step: null };

const contextFor = (cwd, env) => installContext({ index: openCatalog({ env }), cwd, env });
const hostOf = (host) => (LIVE_HOSTS.includes(host) ? host : LIVE_HOSTS[0]);

/** The text under one `## <name>` heading of an item's body. */
const section = (body, name) => new RegExp(`^## ${name}[ \\t]*\\n([\\s\\S]*?)(?=\\n## |$(?![\\s\\S]))`, "m").exec(body)?.[1].trim() ?? "";

/** Is this adoption still good, here and now? → { ok:true, plan, record, row } or { ok:false, why }. Writes nothing. */
function adoptPlan(ctx, p, host) {
  const no = (why) => ({ ok: false, why });
  const found = lookup(ctx.index, p.item);
  if (found.refused) return no(found.refused);
  const { row, record } = found;
  const byHand = `the user can install it: \`${command(`catalog install ${p.item}`)}\``;
  if (row.status !== "accepted") return no(`${p.item} is ${row.status}${record.meta.replaced_by ? `; ${record.meta.replaced_by} replaces it` : ""}`);
  if (row.version !== p.version) return no(`${p.item} is version ${row.version} here, not ${p.version}`);
  if (row.tier === "experimental") return no(`${p.item} is experimental: ${byHand} --allow-experimental`);
  if (record.meta.gate?.length) return no(`${p.item} has a gate (${record.meta.gate.join(", ")}): ${byHand}`);
  const plan = planInstall(ctx, { ids: [p.item], scope: p.scope, host, as: p.as ?? null });
  if (plan.refusals.length) return no(plan.refusals[0]);
  // Only skill folders are written by a proposal; an agent file, a template or a rule is the user's own to place.
  if (plan.actions.some((a) => a.form !== "skill")) return no(`${p.item} needs more than skill folders: ${byHand}`);
  if (!plan.actions.some((a) => a.id === p.item)) {
    const skip = plan.skips.find((s) => s.id === p.item);
    return no(skip ? `${p.item}: ${skip.why}` : `${p.item} installs no skill: ${byHand}`);
  }
  return { ok: true, plan, record, row };
}

/** `<path> <sha>` of every file a plan writes: what the review shows and signs. */
const writesOf = (plan) => plan.actions.flatMap((a) => a.files.map((f) => `${f.path} ${sha256(f.text).slice(0, 12)}`));

const unreadable = { ok: false, why: "the catalog data can't be read (catalog doctor says why)" };

/** Submit: check the item against the disk and keep what the review shows. */
export function resolveAdopt({ cwd, p, env = process.env, host = null }) {
  let ctx;
  try {
    ctx = contextFor(cwd, env);
  } catch {
    return unreadable;
  }
  const r = adoptPlan(ctx, p, hostOf(host));
  if (!r.ok) return r;
  const { meta, body } = r.record;
  const stops = section(body, "Stops").slice(0, 800);
  const writes = writesOf(r.plan);
  return {
    ok: true,
    p: {
      ...p, base_sha256: null, to_host: hostOf(host), item_tier: r.row.tier, licence: `${meta.provenance.license} ${meta.provenance.origin}`,
      about: meta.description ?? meta.summary, ...(stops ? { stops } : {}), plan: planLines(ctx, r.plan).join("\n"),
      writes,
    },
  };
}

/** The folders that do not exist yet on the way to these files, deepest first. */
function newFolders(files) {
  const out = new Set();
  for (const file of files) for (let d = path.dirname(file); !fs.existsSync(d) && d !== path.dirname(d); d = path.dirname(d)) out.add(d);
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * Apply: write every folder of the plan, or none. → { ok, text, ops }: one create op per file, the marker included, so
 * the generic undo removes exactly what was written. The ledger rows follow in afterApply.
 */
export async function applyAdopt({ cwd, p, env = process.env }) {
  if (p.item !== p.target) return { ok: false, why: "the item is not the proposal's target" };
  let ctx;
  try {
    ctx = contextFor(cwd, env);
  } catch {
    return unreadable;
  }
  const release = await catalogLock(ctx);
  try {
    const r = adoptPlan(ctx, p, hostOf(p.to_host));
    if (!r.ok) return r;
    // Planned again from the disk and the data as they are now: only what the review showed is written.
    if (JSON.stringify(writesOf(r.plan).sort()) !== JSON.stringify([...(p.writes ?? [])].sort())) {
      return { ok: false, why: "what it would write now is not what the review showed: submit it again", outdated: true };
    }
    if (p.scope === "project" && !ctx.key) return { ok: false, why: "this folder could not be registered as a project" };
    const jobs = r.plan.actions.map((action) => {
      const place = placeOf(ctx, action);
      return { action, place, levels: missingLevels(place.dir) };
    });
    const dirs = newFolders(jobs.flatMap(({ action, place }) => [...action.files.map((f) => path.join(place.dir, f.path)), path.join(place.dir, action.as, MARKER)]));
    const made = [];
    try {
      for (const job of jobs) {
        for (const old of listInstalls(ctx).filter((i) => sameInstall(i, job.action) && !i.untracked)) dropRecord(ctx, old);
        const step = process.env.NODE_TEST_CONTEXT && adoptSeam.step ? adoptSeam.step : undefined;
        made.push({ ...job, record: writeInstall(ctx, job.action, step, "wrapup") });
      }
    } catch (e) {
      for (const { action, place, record } of made) {
        removeFolder(place.dir, action.as);
        dropRecord(ctx, record);
      }
      for (const { place, levels } of jobs) {
        recoverStaging(place.dir);
        removeMade(place.dir, levels);
      }
      return { ok: false, why: `couldn't write it (${String(e.message).slice(0, 160)}): nothing was installed` };
    }
    const ops = made.flatMap(({ action, place, record }) => [...record.files.map((f) => f.path), `${action.as}/${MARKER}`].map((rel) => {
      const file = path.join(place.dir, rel);
      return { type: "create", path: file, after: sha256(fs.readFileSync(file, "utf8")), display: shown(ctx, action.scope, file), dirs };
    }));
    for (const { action } of made) logUse(ctx.index, { e: "install", id: action.id }, { cwd, env });
    return { ok: true, text: `Installed ${made.map((m) => m.action.as).join(" and ")} (${p.scope} scope).`, ops };
  } finally {
    release();
  }
}

/** A skill folder an undo may touch besides the project and the user's skills: every live host's, at the project's root. */
export function extraRoot(cwd, real, env = process.env) {
  const home = path.resolve(env.HOME ?? env.USERPROFILE ?? os.homedir());
  const ctx = { home, projectDir: projectRoot(cwd, home), env };
  for (const host of LIVE_HOSTS) {
    for (const scope of SCOPES) {
      const root = placeOf(ctx, { form: "skill", host, scope })?.dir;
      if (root && inside(realOrResolved(root), real)) return root;
    }
  }
  return null;
}

/** The ledger's rows for what an adoption just wrote. */
async function recordAdopted({ cwd, env }) {
  const ctx = contextFor(cwd, env);
  await catalogWrite(ctx, (ledger) => {
    for (const install of listInstalls(ctx).filter((i) => i.by === "wrapup")) recordRows(ctx, ledger, install);
  });
}

/** A skill edit on an installed copy (its folder holds the marker) marks the ledger row, for the update logic. */
async function markEdited({ cwd, p, env }) {
  if (!["project", "user"].includes(p.scope) || !readMarker(path.join(skillsDir(p.scope, cwd, env), p.target))) return;
  const ctx = contextFor(cwd, env);
  await catalogWrite(ctx, (ledger) => {
    const install = listInstalls(ctx).find((i) => i.host === LIVE_HOSTS[0] && i.scope === p.scope && i.form === "skill" && i.as === p.target && !i.untracked);
    if (!install) return;
    const at = rowsAt(ctx, install);
    if (!installRows(ledger, at).item) recordRows(ctx, ledger, install);
    installRows(ledger, at).item.edited = true;
  });
}

/** Runs after the write, so it says nothing and refuses nothing. */
export async function afterApply(ctx) {
  await (ctx.p.kind === "catalog-adopt" ? recordAdopted(ctx) : markEdited(ctx));
  return null;
}
