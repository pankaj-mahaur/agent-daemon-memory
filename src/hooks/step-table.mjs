// The hook dispatcher's step tables (packs-2 P0.1a): one table per event, so a part adds a row instead of editing the
// dispatcher. This module imports only the packs' data-only row manifest (packs/step-rows.mjs: data and lazy imports, nothing static): rows hold lazy `() => import()` bodies, so reading the table costs no more than
// the dispatcher's own start (the tool.before path stays near node's own start-up).
//
// A row: { id, name, own, hosts, matcher, plugin, selfSkip, minLeftMs, run, prefetch? }
//   id         "core.<name>": every row today is the dispatcher's own (core); a pack's rows will carry its pack name
//   name       the step's name: what `pluginSkips` is asked and what ROUTES names
//   own        only this package's own entries run it: the plugin credits no older dispatcher with it (OWN_ONLY_STEPS)
//   hosts      null = every host (the dispatcher never filtered by host; the install decides who gets the route)
//   matcher    null = every call; else the tool names the row runs for (tool.after)
//   plugin     null = on both entries; true = only the plugin's own entry; false = only ad's / the launcher's
//   selfSkip   the body asks `pluginSkips` itself (at its own point), so the runner does not
//   minLeftMs  Stop only: skipped when less than this is left of the shared deadline (STOP_DEADLINE_MS from process start)
//   prefetch   Stop only, optional: (ctx) => starts background work before the rows run (the handoff draft's git status); may return a cancel function the runner calls at the end
//   run        async (ctx) => result; never throws out of the dispatcher (the runner catches where the old body did)
//
// Two events are not row lists: prompt.submit shares locals across its body and a typed command blanks the prompt for the
// extractor, and session.start is one long body. They get phases (PHASES), not rows.
//
// The tables are the source of OWN_ONLY_STEPS (hooks/routes.mjs). ROUTES and EVENTS stay literal there: they carry the host
// config (host events, matchers, timeouts) and ad's own rows, which no table can derive; test/routes-set-equality.test.mjs
// holds them to what they were and test/step-table.test.mjs checks the two agree.

import { PACK_ROWS, PACK_TYPED_HANDLERS } from "../packs/step-rows.mjs";

/** Stop's shared deadline: this long after the hook process started (the host's limit is 5 s; spike S5, docs/plans). */
export const STOP_DEADLINE_MS = 4200;

// A pack's row: the same shape, the pack's name in the id. Its body is a lazy import of the pack's own module, so this table still imports nothing.
const packRow = (pack, name, o = {}) => ({ id: `${pack}.${name}`, name, own: false, hosts: null, matcher: null, plugin: null, selfSkip: false, minLeftMs: 0, prefetch: null, ...o });

const core = (name, o = {}) => ({ id: `core.${name}`, name, own: false, hosts: null, matcher: null, plugin: null, selfSkip: false, minLeftMs: 0, prefetch: null, ...o });

const CHANGE_TOOLS = Object.freeze(["Write", "Edit", "MultiEdit", "NotebookEdit", "Bash"]);
const FILE_NOTE_TOOLS = Object.freeze(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Bash", "PowerShell"]);

export const STEP_TABLE = Object.freeze({
  // One table for both entries: ad's (the delete block and the rules, then the trust guard) and the plugin's (the delete block, then the guard).
  "tool.before": Object.freeze([
    core("rules-check", { selfSkip: true, run: (ctx) => import("./core/tool-before.mjs").then((m) => m.rulesCheck(ctx)) }),
    core("verify-guard", { own: true, selfSkip: true, run: (ctx) => import("./core/tool-before.mjs").then((m) => m.verifyGuard(ctx)) }),
    // The saved notes about the file this call opens or changes: text beside the call, never a decision (packs/file-notes.mjs).
    packRow("guide", "file-notes", { hosts: Object.freeze(["claude"]), plugin: true, selfSkip: true, matcher: FILE_NOTE_TOOLS, run: (ctx) => import("../packs/file-notes.mjs").then((m) => m.fileNotesStep(ctx)) }),
    // The project's checks, named once code has changed in a second file (packs/checks-moment.mjs).
    packRow("guide", "checks-moment", { hosts: Object.freeze(["claude"]), plugin: true, selfSkip: true, matcher: CHANGE_TOOLS, run: (ctx) => import("../packs/checks-moment.mjs").then((m) => m.checksMomentStep(ctx)) }),
  ]),
  "tool.after": Object.freeze([
    core("scheduled-hashes", { matcher: Object.freeze(["CronCreate", "ScheduleWakeup"]), run: (ctx) => import("./core/tool-after.mjs").then((m) => m.scheduledHashes(ctx)) }),
    core("verify-recorder", { own: true, selfSkip: true, matcher: Object.freeze(["Bash"]), run: (ctx) => import("./core/tool-after.mjs").then((m) => m.verifyRecorder(ctx)) }),
  ]),
  "subagent.stop": Object.freeze([core("subagent-hashes", { run: (ctx) => import("./core/subagent-stop.mjs").then((m) => m.subagentHashes(ctx)) })]),
  // Only the packs' quiet rows (the handoff draft): nothing on Stop blocks the turn or speaks (hooks/stop-steps.mjs).
  stop: Object.freeze([...PACK_ROWS.stop]),
  "pre.compact": Object.freeze([core("wrapup-snapshot", { own: true, run: (ctx) => import("./core/wrapup.mjs").then((m) => m.preCompact(ctx)) }), ...PACK_ROWS["pre.compact"]]),
  "session.mark": Object.freeze([core("wrapup-mark", { own: true, run: (ctx) => import("./core/wrapup.mjs").then((m) => m.sessionMark(ctx)) }), ...PACK_ROWS["session.mark"]]),
  // ad's own dispatcher serves its skill-use today.
  // skill-log (Claude only): a Skill tool call, a typed /skill, a SKILL.md Read; own, so an ad install that has its own skill-use never double-runs it.
  // It is served by the plugin's own hooks.json entries (scripts/build-host-packages.mjs), not by ROUTES: it needs the host's `if` filter.
  "skill.use": Object.freeze([packRow("evolve", "skill-log", { own: true, hosts: Object.freeze(["claude"]), run: (ctx) => import("../packs/evolve/hooks.mjs").then((m) => m.skillLogStep(ctx)) })]),
});

/**
 * Typed-command handlers: the prompt.submit phase before the core row. { name, own, match(prompt, host, source), run(ctx) }.
 * The first that claims the prompt sets ctx.suppress, which core treats exactly as a typed /mode: no capture, an empty prompt
 * for the extractor. `run` answers { systemMessage?, context? }, which joins the output. Empty until a pack registers one.
 * (Mutable on purpose: a pack's index fills it, a test injects a dummy and takes it out.)
 */
export const TYPED_HANDLERS = [
  ...PACK_TYPED_HANDLERS,
  // The skill usage log's prompt observer (packs/evolve/hooks.mjs): it never claims a prompt; `match` does its work and answers false.
  { name: "skill-log-prompt", own: true, observer: true, match: (prompt, host, source, ctx) => import("../packs/evolve/hooks.mjs").then((m) => m.promptObserver.match(prompt, host, source, ctx)), run: async () => ({}) },
];

/** The most one tail hook may take; a slower one adds nothing (session start must stay inside its host limit). */
export const TAIL_HOOK_MAX_MS = 800;

/**
 * session.start's tail hooks: { name, run({opts, text}) => string|null }, appended after the token budget (session-start.mjs).
 * They run inside runSessionStart, so they do not run when ad's own entry owns session start (the plugin's early branch returns
 * before it): that mixed-install case is the plugin's own renderer's job (packs-2 P0.1b / P0.3).
 */
export const SESSION_START_TAIL = [
  // The pack group (packs-2 3.5): the packs' one-line states, after the budget. Empty (and free) while no pack has a line.
  { name: "packs-group", run: (a) => import("../packs/session-group.mjs").then((m) => m.packGroupTail(a)) },
  // The guide (packs/guide.mjs): what this plugin has in this project. A few file reads; nothing is worked out here.
  { name: "guide", run: (a) => import("../packs/guide.mjs").then((m) => m.guideTail(a)) },
  // One line, once, about an earlier session that ended without a wrap-up (wrapup/waiting.mjs). A few file reads.
  { name: "wrapup-waiting", run: (a) => import("../wrapup/waiting.mjs").then((m) => m.waitingTail(a)) },
  // The skill index's only builder (packs-2 4.4): a stat of the skill folders, a rebuild only on a change; it adds no text.
  { name: "skill-index-refresh", run: (a) => import("../packs/evolve/hooks.mjs").then((m) => m.refreshTail(a)) },
];

export const PHASES = Object.freeze({
  "prompt.submit": Object.freeze({ typedHandlers: TYPED_HANDLERS, core: core("prompt-submit", { selfSkip: true, run: (ctx) => import("./core/prompt-submit.mjs").then((m) => m.promptSubmit(ctx)) }) }),
  "session.start": Object.freeze({ tail: SESSION_START_TAIL, core: core("session-start", { selfSkip: true, run: (ctx) => import("./core/session-start.mjs").then((m) => m.sessionStart(ctx)) }) }),
});

/** Every row of every table, once. */
export const allRows = () => [...Object.values(STEP_TABLE).flat(), ...Object.values(PHASES).map((p) => p.core)];

/**
 * The rows of an event that apply to this call. `tool` is the payload's tool_name (tool.after rows carry a matcher);
 * `plugin` is whether this is the plugin's own entry.
 */
export function rowsFor(event, { host = null, plugin = false, tool = null } = {}) {
  return (Object.hasOwn(STEP_TABLE, event) ? STEP_TABLE[event] : []).filter((r) => (r.hosts === null || r.hosts.includes(host)) && (r.matcher === null || r.matcher.includes(tool)) && (r.plugin === null || r.plugin === plugin));
}

/**
 * Run a row list in order (tool.after, subagent.stop, session.mark, pre.compact). Unless the row asks `pluginSkips` itself, a row
 * the plugin's copy leaves to ad's own entry (ad's entry runs the step) is skipped. A row's own throw goes to the dispatcher's catch,
 * as the bodies' did before the tables.
 */
export async function runRows(rows, ctx) {
  for (const row of rows) {
    if (!row.selfSkip && (await ctx.pluginSkips(row.name, ctx.host))) continue;
    await row.run(ctx);
  }
}

/** The steps only this package's own entries run (own: true rows): the plugin credits no other dispatcher with them. */
export const ownOnlySteps = () => [...new Set(allRows().filter((r) => r.own).map((r) => r.name))];
