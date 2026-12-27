// `catalog adapt`: the plan, which writes nothing, then the copy. It is recorded like an install, so
// status, update and uninstall know it; `derives` is what keeps them off its text. Who may call the
// write half is gate.mjs's.
import fs from "node:fs";
import path from "node:path";
import { resultProblem } from "../../packs/evolve/powers.mjs";
import { needSupport } from "./hosts.mjs";
import { checkedRecord, ledgerRows, writeInstall } from "./install.mjs";
import { LIVE_HOSTS, dropRecord, fromAnchor, listInstalls, placeOf, refFor, sameInstall, shown } from "./installed.mjs";
import { normalise } from "./item.mjs";
import { draftProblems, renderAddon } from "./overlay.mjs";
import { LEDGER_MAX } from "./ledger.mjs";
import { PathRefused, below, sha256, writable } from "./safe-fs.mjs";
import { lookup } from "./serve.mjs";
import { catalogWrite, recordRows } from "./write.mjs";

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ADAPTABLE = ["skill", "workflow", "preset"];
const DRAFT_BYTES = 64 * 1024;

/** -> { text } or { why }. The user named the file; a link or a device is still not read. */
function readDraft(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return { why: `no such draft file: ${file}` };
  if (!stat.isFile() || stat.size > DRAFT_BYTES) return { why: `the draft must be a plain file of at most ${DRAFT_BYTES / 1024} KB` };
  return { text: normalise(fs.readFileSync(file, "utf8")) };
}

/**
 * What `adapt` would do; writes nothing. `req`: { ids: [id], as, from (a path), host,
 * allowExperimental, expect }. `expect` is the draft's hash in the plan the user was shown.
 */
export function planAdapt(ctx, { ids = [], as = null, from = null, host = "claude-code", allowExperimental = false, expect = null }) {
  const [id] = ids;
  const plan = { id, host, scope: "project", from, actions: [], refusals: [], notes: [] };
  const no = (why) => (plan.refusals.push(why), plan);
  if (!LIVE_HOSTS.includes(host)) return no(`installs go to ${LIVE_HOSTS.join(" or ")}, not ${String(host).slice(0, 40)}`);
  if (!ctx.projectDir) return no("an adapted copy belongs to a project: run this in the project folder");
  const found = lookup(ctx.index, id);
  if (found.refused) return no(found.refused);
  const { row } = found;
  const record = checkedRecord(ctx.index, row);
  const { meta } = record;
  if (meta.kind === "rule" || meta.kind === "template") return no(`${id} is a ${meta.kind}: \`catalog use ${id}\` makes your own file of it`);
  if (!ADAPTABLE.includes(meta.kind)) return no(`${id} is a ${meta.kind}: only a skill, workflow or preset is adapted`);
  if (row.tier === "experimental" && !allowExperimental) return no(`${id} is experimental: add --allow-experimental to take it`);
  const lacking = (meta.needs ?? []).filter((n) => needSupport(host, n) === "unverified");
  if (lacking.length) return no(`${id} is not available on this host: ${lacking.join(", ")}`);
  const name = as ?? `${id}-here`;
  if (!NAME.test(name) || name.startsWith("catalog-") || Object.hasOwn(ctx.index.data("shipped-names.json").names, name)) return no(`${name.slice(0, 80)} is a taken or unusable name: pick another with --as`);

  let draft = null;
  if (from !== null) {
    const read = readDraft(from);
    if (read.why) return no(read.why);
    draft = read.text;
    if (expect !== null && sha256(draft).slice(0, 12) !== expect) return no("the draft changed since the plan you saw: run adapt again");
    plan.refusals.push(...draftProblems(draft));
    if (plan.refusals.length) return plan;
  }

  try {
    const installs = listInstalls(ctx).filter((i) => i.host === host);
    const place = placeOf(ctx, { form: "skill", host, scope: "project" });
    const folder = below(place.anchor, fromAnchor(place, name));
    if (folder.stat) return no(`${shown(ctx, "project", folder.file)} exists: pick another name with --as`);
    const spot = path.join(place.dir, name);
    if (!writable(place.dir)) return no(`${shown(ctx, "project", place.dir)} is not writable`);
    const skills = new Map(installs.filter((i) => i.form === "skill" && !i.derives).map((i) => [i.id, i.as]));
    const item = { row, record };
    const refForItem = refFor(host, skills);
    const files = renderAddon(item, { host, as: name, draft, refForItem });
    const powers = resultProblem(renderAddon(item, { host, as: name, refForItem })[0].text, files[0].text);
    if (powers) return no(powers);
    if (ledgerRows(ctx) + 1 + files.length > LEDGER_MAX) return no(`the catalog ledger holds at most ${LEDGER_MAX} entries: uninstall items first`);
    plan.actions.push({
      id, as: name, version: row.version, sha: row.sha, kind: meta.kind, tier: row.tier, host, scope: "project", key: ctx.key, form: "skill", parent: null,
      listed: false, chars: 0, files, spot, meta, derives: `${id}@${row.version}`, drafted: draft !== null, draftSha: draft === null ? null : sha256(draft).slice(0, 12),
    });
    for (const need of meta.links?.requires ?? []) {
      if (!installs.some((i) => i.id === need)) plan.notes.push(`${id} requires ${need}, which this does not write (catalog plan ${need})`);
    }
  } catch (e) {
    if (!(e instanceof PathRefused)) throw e;
    return no(e.message);
  }
  return plan;
}

export function adaptLines(ctx, plan, { done = false } = {}) {
  const out = [done ? `catalog adapt ${plan.id}` : `catalog adapt ${plan.id} (plan)`];
  for (const a of plan.actions) {
    const refs = a.files.filter((f) => f.path.startsWith(`${a.as}/references/`)).length;
    out.push(`  ${done ? "wrote" : "write"} ${shown(ctx, a.scope, path.join(a.spot, "SKILL.md"))} (${a.files[0].text.length} characters)${refs ? ` + references/ (${refs} file${refs === 1 ? "" : "s"})` : ""}  typed`);
    out.push(`  text: ${a.drafted ? `your draft ${plan.from} (${a.draftSha})` : `the shipped text of ${a.derives}`}`);
    out.push(`  derived from ${a.derives}: it is yours to edit; a later catalog text waits beside it and is never written over it`);
  }
  for (const n of plan.notes) out.push(`  note: ${n}`);
  for (const r of plan.refusals) out.push(`  refused: ${r}`);
  if (plan.actions.length) out.push(`  rollback: catalog uninstall ${plan.actions.map((a) => a.as).join(" ")} --scope project --host ${plan.actions[0].host}${plan.actions.some((a) => a.drafted) ? " (a copy of your draft is left in place)" : ""}`);
  return out;
}

/** Plan again under the lock and write it. -> the plan, with `done` true when it was written. */
export async function applyAdapt(ctx, req, { step } = {}) {
  return catalogWrite(ctx, (ledger) => {
    const plan = planAdapt(ctx, req);
    if (!plan.refusals.length && !ctx.key) plan.refusals.push("this folder could not be registered as a project");
    if (plan.refusals.length) return plan;
    for (const action of plan.actions) {
      for (const old of listInstalls(ctx).filter((i) => sameInstall(i, action) && !i.untracked)) dropRecord(ctx, old);
      recordRows(ctx, ledger, writeInstall(ctx, action, step));
    }
    return { ...plan, done: true };
  });
}
