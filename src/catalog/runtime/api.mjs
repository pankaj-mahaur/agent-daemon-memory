// The functions behind `memory.catalog` (docs/api.md). Reviewed items only, and every answer is a
// fresh copy of plain data: a host app can't change what the next call reads. `install` is the one
// write, and passes the same gate as the command.
import { cachedFacts, projectFacts } from "./answers.mjs";
import { statusRows } from "./drift.mjs";
import { catalogGate } from "./gate.mjs";
import { CatalogRefused, applyInstall, planInstall, planLines } from "./install.mjs";
import { installContext, nameOf } from "./installed.mjs";
import { recommend } from "./recommend.mjs";
import { search } from "./search.mjs";
import { listed, servedData } from "./serve.mjs";

// The cache's own fields (format, fingerprint, time) are not part of the answer.
const publicFacts = ({ stack, field, monorepo, host }) => ({ stack, field, monorepo, host });

function needCwd(cwd, verb) {
  if (typeof cwd !== "string" || !cwd) throw new TypeError(`catalog.${verb} needs cwd, the project folder`);
}

/** Only the options of an install a host may set, with their types checked. */
function request({ ids = [], bundle = null, scope = "project", host = "claude-code", as = null, listed, withOptional, allowExperimental }) {
  if (!Array.isArray(ids) || ids.some((i) => typeof i !== "string")) throw new TypeError("catalog: ids is a list of item ids");
  return { ids, bundle, scope, host, as, listed: listed === true, withOptional: withOptional === true, allowExperimental: allowExperimental === true };
}

const planData = (ctx, plan) => ({
  schema: 1,
  scope: plan.scope,
  host: plan.host,
  actions: plan.actions.map((a) => ({ id: a.id, as: nameOf(a), kind: a.kind, version: a.version, form: a.form, listed: a.listed, files: a.files.map((f) => f.path) })),
  skips: plan.skips,
  manual: plan.manual,
  optional: plan.optional,
  onDemand: plan.onDemand,
  refusals: plan.refusals,
  listed: plan.listed,
  lines: planLines(ctx, plan),
});

const row = ({ id, kind, title, summary, category, sub, tier, status, version, cost, tags, siblings }) => ({ id, kind, title, summary, category, sub, tier, status, version, delivery: cost, tags, siblings });

const READS = {
  detect(index, { cwd }, env) {
    needCwd(cwd, "detect");
    return publicFacts(projectFacts(index, cwd, env));
  },
  recommend(index, { cwd }, env) {
    needCwd(cwd, "recommend");
    const got = recommend(projectFacts(index, cwd, env), servedData(index));
    return { ...got, facts: publicFacts(got.facts) };
  },
  bundles: (index) => servedData(index).bundles,
  // Only the options a host may set: the rest of search() is the CLI's and the ranking's own.
  search(index, { query, kind, category, stack, field, include, limit, cwd }, env) {
    return search(index, { query, kind, category, stack, field, include, limit, facts: cachedFacts(cwd, { env, dataDir: index.dir }) });
  },
  list: (index, { category, include = [] }) => listed(index, include).filter((r) => !category || r.category === category).map(row),
  plan(index, args, env) {
    needCwd(args.cwd, "plan");
    const ctx = installContext({ index, cwd: args.cwd, env });
    return planData(ctx, planInstall(ctx, request(args)));
  },
  status(index, { cwd }, env) {
    needCwd(cwd, "status");
    return { installs: statusRows(installContext({ index, cwd, env })) };
  },
};

/** One read over an opened catalog. */
export const catalogRead = (verb, index, args, { env }) => structuredClone(READS[verb](index, args, env));

/**
 * Install for the user who runs the host app in their own terminal: the plan, the gate, the write.
 * A refusal throws CatalogRefused (code CATALOG_REFUSED) and nothing changes.
 */
export async function catalogInstall(index, args, { env, seams = {}, out = (line) => console.log(line) }) {
  needCwd(args.cwd, "install");
  const ctx = installContext({ index, cwd: args.cwd, env });
  const req = request(args);
  let plan = planInstall(ctx, req);
  const refuse = (p) => new CatalogRefused([...p.refusals, "Nothing changed."].join("\n"));
  if (plan.refusals.length) throw refuse(plan);
  if (plan.actions.length) {
    const flags = [["--bundle", req.bundle], ["--scope", req.scope === "user" && "user"], ["--host", req.host !== "claude-code" && req.host], ["--as", req.as]];
    const switches = [["--listed", req.listed], ["--with-optional", req.withOptional], ["--allow-experimental", req.allowExperimental]];
    const command = ["catalog install", ...req.ids, ...flags.filter(([, v]) => v).flat(), ...switches.filter(([, on]) => on).map(([flag]) => flag)].join(" ");
    const refused = await catalogGate({ command, data: index, env, out, ...seams });
    if (refused) throw new CatalogRefused(refused);
    plan = await applyInstall(ctx, req);
    if (!plan.done) throw refuse(plan);
  }
  const { actions, skips, manual } = planData(ctx, plan);
  return structuredClone({ installed: actions, skips, manual });
}
