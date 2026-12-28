// The verbs that need the install records: `plan | status | stats | verify | doctor` only read, and so
// does `use --print`; `install | uninstall | update | pin | unpin | adapt | use` print their plan, pass
// the gate (the user's own terminal), ask once and write. Exit codes: 0 done, 1 not done, 2 usage or refused.
import path from "node:path";
import { adaptLines, applyAdapt, planAdapt } from "./adapt.mjs";
import { doctorRows, doctorText, statusText, verifyInstalls, verifyText } from "./doctor.mjs";
import { catalogGate } from "./gate.mjs";
import { applyInstall, applyUninstall, planInstall, planLines, planUninstall, uninstallLines } from "./install.mjs";
import { LIVE_HOSTS, installContext, undoneRecords } from "./installed.mjs";
import { statsText } from "./stats.mjs";
import { applyUse, planUse, useLines } from "./use.mjs";
import { catalogWrite } from "./write.mjs";
import { applyPin, applyUpdate, hasWrites, pinLines, planPin, planUpdate, updateLines } from "./update.mjs";

export const VERB_USAGE = [
  "  plan <id...>|--bundle <id> [--scope project|user] [--host " + LIVE_HOSTS.join("|") + "] [--as name] [--listed]",
  "                             [--with-optional] [--allow-experimental]: what an install would write",
  "  status [--drift]           what is installed here, and what is behind or waiting for a merge",
  "  verify                     installed copies against their records and this catalog",
  "  stats [--days n]           this project's catalog use: never-used items, searches with no confident match",
  "  doctor                     the catalog's checks",
  "  use <id> --print           a template's or rule's text; writes nothing",
  "changes, in your own terminal only (each prints its plan first; --dry-run stops there, --yes skips the question):",
  "  install <id...>|--bundle <id> (options as plan)",
  "  uninstall <id...>|--all [--scope s] [--host h]",
  "  update [<id...>] [--keep-mine|--merge]",
  "  pin <id> [--version n], unpin <id>",
  "  adapt <id> [--as name] [--from draft] [--host h]: your own copy of an item, for this project",
  "  use <id> [--out docs/...md]: a template or rule as a new file of yours, never written over",
];

const TARGET = { "--scope": "scope", "--host": "host" };
const INSTALL = { values: { ...TARGET, "--bundle": "bundle", "--as": "as" }, flags: { "--listed": "listed", "--with-optional": "withOptional", "--allow-experimental": "allowExperimental" } };
const WRITE = { "--dry-run": "dryRun", "--yes": "yes" };
const VERBS = {
  plan: INSTALL,
  install: { values: INSTALL.values, flags: { ...INSTALL.flags, ...WRITE } },
  uninstall: { values: TARGET, flags: { "--all": "all", ...WRITE } },
  update: { values: TARGET, flags: { "--keep-mine": "keepMine", "--merge": "merge", ...WRITE } },
  pin: { values: { ...TARGET, "--version": "version" }, flags: WRITE },
  unpin: { values: TARGET, flags: WRITE },
  adapt: { values: { "--host": "host", "--as": "as", "--from": "from" }, flags: { "--allow-experimental": "allowExperimental", ...WRITE } },
  use: { values: { "--host": "host", "--out": "out" }, flags: { "--print": "print", "--allow-experimental": "allowExperimental", ...WRITE } },
  status: { values: {}, flags: { "--drift": "drift" } },
  stats: { values: { "--days": "days" }, flags: {} },
  verify: { values: {}, flags: {} },
  doctor: { values: {}, flags: {} },
};

export const INSTALL_VERBS = Object.freeze(Object.keys(VERBS));

export class VerbUsageError extends Error {}

function parse(verb, argv) {
  const { values, flags } = VERBS[verb];
  const req = { ids: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) req.ids.push(a);
    else if (Object.hasOwn(flags, a)) req[flags[a]] = true;
    else if (Object.hasOwn(values, a)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) throw new VerbUsageError(`${a} needs a value`);
      req[values[a]] = value;
    } else throw new VerbUsageError(`unknown option ${a.slice(0, 40)}`);
  }
  if (req.scope && !["project", "user"].includes(req.scope)) throw new VerbUsageError("--scope is project or user");
  if (req.version !== undefined) {
    if (!/^\d{1,6}$/.test(req.version)) throw new VerbUsageError("--version takes a whole number");
    req.version = Number(req.version);
  }
  if (req.keepMine && req.merge) throw new VerbUsageError("--keep-mine and --merge do not go together");
  if (req.days !== undefined) {
    if (!/^\d{1,3}$/.test(req.days) || Number(req.days) < 1) throw new VerbUsageError("--days takes a whole number from 1");
    req.days = Number(req.days);
  }
  if (["status", "stats", "verify", "doctor"].includes(verb) && req.ids.length) throw new VerbUsageError(`${verb} takes no words`);
  if (verb === "uninstall" && Boolean(req.all) === Boolean(req.ids.length)) throw new VerbUsageError("uninstall takes item ids, or --all");
  if (req.print && req.out !== undefined) throw new VerbUsageError("--print and --out do not go together");
  if (["pin", "unpin", "adapt", "use"].includes(verb) && req.ids.length !== 1) throw new VerbUsageError(`${verb} takes one item id`);
  return req;
}

/** The write verbs as { plan, lines, empty, apply }. */
const WRITES = {
  install: { plan: planInstall, lines: planLines, empty: (p) => !p.actions.length, apply: applyInstall },
  uninstall: { plan: planUninstall, lines: uninstallLines, empty: (p) => !p.actions.some((a) => !a.untracked && !a.blocked), apply: applyUninstall },
  update: { plan: planUpdate, lines: updateLines, empty: (p) => !hasWrites(p), apply: applyUpdate },
  pin: { plan: planPin, lines: (ctx, p, o) => pinLines(p, o), empty: (p) => !p.actions.length, apply: applyPin },
  adapt: { plan: planAdapt, lines: adaptLines, empty: (p) => !p.actions.length, apply: applyAdapt },
  use: { plan: planUse, lines: useLines, empty: (p) => !p.actions.length, apply: applyUse },
};

function done(verb, ctx, result) {
  if (verb === "adapt" && result.host === "claude-code") return ["If /<name> is missing in an open session, run /reload-skills."];
  if (verb !== "install") return [];
  const out = [`installed ${result.actions.length} item${result.actions.length === 1 ? "" : "s"}.`];
  if (result.host === "claude-code" && result.actions.some((a) => a.form === "skill")) out.push("If /<name> is missing in an open session, run /reload-skills.");
  if (result.actions.some((a) => a.form === "outbox")) out.push("The lessons wait for review: read them in with `learnings import <file>`, then accept what you want.");
  return out;
}

async function ask(question) {
  const rl = (await import("node:readline")).createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => (rl.close(), resolve(a))));
}

/** -> the exit code. `seams` (isTTY, ancestry, dialog, ask) count only under this repo's own tests, in the gate. */
export async function verbMain(verb, argv, { index, out, err, env, cwd, seams = {} }) {
  const req = parse(verb, argv);
  const ctx = installContext({ index, cwd, env });

  // After a wrap-up undo the ledger and the base copy are put in step with the disk.
  if (["status", "verify"].includes(verb) && undoneRecords(ctx).length) await catalogWrite(ctx, () => {});
  if (verb === "status") return out(statusText(ctx, req)), 0;
  if (verb === "stats") return out(statsText(ctx, req)), 0;
  if (verb === "verify") {
    const rows = verifyInstalls(ctx);
    return out(verifyText(rows)), rows.some((r) => r.problems.length) ? 1 : 0;
  }
  if (verb === "doctor") {
    const rows = doctorRows(ctx);
    return out(doctorText(rows)), rows.some((r) => !r.ok) ? 1 : 0;
  }
  if (verb === "plan") {
    const plan = planInstall(ctx, req);
    return out(planLines(ctx, plan).join("\n")), plan.refusals.length ? 2 : 0;
  }

  const kind = verb === "unpin" ? "pin" : verb;
  const write = WRITES[kind];
  // A draft is named from where the user stands.
  const request = kind === "pin" ? { ...req, pin: verb === "pin" } : req.from !== undefined ? { ...req, from: path.resolve(cwd, req.from) } : req;
  const plan = write.plan(ctx, request);
  if (plan.print !== undefined) return out(plan.print), 0;
  out(write.lines(ctx, plan).join("\n"));
  // A name that is not installed is "not done"; a rule of the plan is a refusal. Either way nothing changes.
  if (plan.refusals.length) return err("Nothing changed."), verb === "uninstall" || verb === "update" ? 1 : 2;
  if (write.empty(plan)) return out("Nothing to change."), 0;
  if (req.dryRun) return out("Dry run: nothing changed."), 0;

  const refused = await catalogGate({ command: ["catalog", verb, ...argv].join(" "), data: index, env, out, ...seams });
  if (refused) return err(refused), 2;
  if (!req.yes && !/^y(es)?$/i.test(String(await (seams.ask ?? ask)("Proceed? [y/N] ")).trim())) return out("Nothing changed."), 1;
  // A draft is written as it was shown, or not at all.
  const result = await write.apply(ctx, verb === "adapt" ? { ...request, expect: plan.actions[0].draftSha } : request);
  // Planned again under the lock: what changed meanwhile may now refuse.
  if (!result.done) return err([...result.refusals, "Nothing changed."].join("\n")), 2;
  out([...write.lines(ctx, result, { done: true }), ...done(verb, ctx, result)].join("\n"));
  return 0;
}
