// The packs' hook rows, as plain data (packs-2 plan 3.2): hooks/step-table.mjs spreads these into its tables. This module imports NOTHING:
// every body is a lazy `() => import()`, so reading it costs a hook process (tool.before included) no more than the table did before.
// A pack adds its rows here (and its typed handlers below), never in step-table.mjs. Pack rows carry the pack's name in their id.
//
//   { id: "<pack>.<name>", name, own, hosts, matcher, plugin, selfSkip, minLeftMs, after, run }   the same row shape as step-table.mjs
//
// `PACK_TYPED_HANDLERS` are the prompt.submit typed handlers: { name, own, match(prompt, host, source), run(ctx) } (hooks/core/prompt-submit.mjs).

// The tools that can write a file (the plan guard's matcher: a Read or a Grep never loads the gate). Shells count for an apply_patch.
const PLAN_WRITE_TOOLS = Object.freeze(["Write", "Edit", "MultiEdit", "NotebookEdit", "apply_patch", "ApplyPatch", "Bash", "PowerShell", "shell", "shell_command", "exec_command", "local_shell", "exec", "container.exec"]);
const row = (pack, name, o) => ({ id: `${pack}.${name}`, name, own: false, hosts: null, matcher: null, plugin: null, selfSkip: false, minLeftMs: 0, after: false, prefetch: null, ...o });

/** event -> rows, appended after the core rows of that event. */
export const PACK_ROWS = Object.freeze({
  // The handoff draft: last in the Stop table, runs even when an earlier row blocked, cannot block, needs 600 ms of the shared deadline.
  // The plan gate (PL3): plan-guard counts the session's product-code writes and nudges once, asks once in plan-only; plan-stop blocks once
  // in plan-only and otherwise only records the line count. Both fail open. plan-stop needs 800 ms of the shared deadline.
  "tool.before": Object.freeze([row("plan", "plan-guard", { matcher: PLAN_WRITE_TOOLS, run: (ctx) => import("./plan/gate.mjs").then((m) => m.planGuard(ctx)) })]),
  stop: Object.freeze([
    row("plan", "plan-stop", { minLeftMs: 800, run: (ctx) => import("./plan/gate.mjs").then((m) => m.planStop(ctx)) }),
    row("handoff", "handoff-draft", { after: true, minLeftMs: 600, prefetch: (ctx) => import("./handoff/steps.mjs").then((m) => m.stopDraftPrefetch(ctx)), run: (ctx) => import("./handoff/steps.mjs").then((m) => m.stopDraft(ctx)) }),
  ]),
  "pre.compact": Object.freeze([row("handoff", "handoff-draft-compact", { run: (ctx) => import("./handoff/steps.mjs").then((m) => m.compactDraft(ctx)) })]),
  "session.mark": Object.freeze([row("handoff", "handoff-end", { run: (ctx) => import("./handoff/steps.mjs").then((m) => m.endStamp(ctx)) })]),
});

// `/<plugin>:handoff save|pin|unpin` on Claude Code, `$<package>-handoff save|pin|unpin` on Codex: the typed prompts the hook sees.
// `match` is async (the prompt hook awaits it): the cheap word test comes first, so a prompt that never says "handoff" costs nothing, and the
// product's names load only for one that does.
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, (c) => "\\" + c);
async function exactForm(prompt) {
  const { PRODUCT } = await import("../product.mjs");
  const re = new RegExp("^\\s*(?:/" + escapeRe(PRODUCT.plugin) + ":handoff|\\$" + escapeRe(PRODUCT.package) + "-handoff)\\s+(save|pin|unpin)\\s*$", "i");
  return re.exec(prompt);
}

export const PACK_TYPED_HANDLERS = Object.freeze([
  Object.freeze({
    name: "handoff-typed",
    own: false,
    match: async (prompt, _host, source) => source?.typed !== false && /handoff/i.test(String(prompt ?? "")) && (await exactForm(String(prompt))) !== null,
    run: async (ctx) => (await import("./handoff/typed.mjs")).runTyped(ctx, (await exactForm(String(ctx.input?.prompt ?? "")))?.[1]?.toLowerCase()),
  }),
]);
