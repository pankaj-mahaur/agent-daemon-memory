// The packs' hook rows, as plain data (packs-2 plan 3.2): hooks/step-table.mjs spreads these into its tables. This module imports only the
// product's names (product.mjs): every body is a lazy `() => import()`, so reading it costs a hook process no more than the table did
// before. A pack adds its rows here (and its typed handlers below), never in step-table.mjs. Pack rows carry the pack's name in their id.
//
//   { id: "<pack>.<name>", name, own, hosts, matcher, plugin, selfSkip, minLeftMs, after, run }   the same row shape as step-table.mjs
//
// `PACK_TYPED_HANDLERS` are the prompt.submit typed handlers: { name, own, match(prompt, host, source), run(ctx) } (hooks/core/prompt-submit.mjs).
// `match` is cheap and synchronous: a regular expression, no import.

import { PRODUCT } from "../product.mjs";

const row = (pack, name, o) => ({ id: `${pack}.${name}`, name, own: false, hosts: null, matcher: null, plugin: null, selfSkip: false, minLeftMs: 0, after: false, ...o });

/** event -> rows, appended after the core rows of that event. */
export const PACK_ROWS = Object.freeze({
  // The handoff draft: last in the Stop table, runs even when an earlier row blocked, cannot block, needs 600 ms of the shared deadline.
  stop: Object.freeze([row("handoff", "handoff-draft", { after: true, minLeftMs: 600, run: (ctx) => import("./handoff/steps.mjs").then((m) => m.stopDraft(ctx)) })]),
  "pre.compact": Object.freeze([row("handoff", "handoff-draft-compact", { run: (ctx) => import("./handoff/steps.mjs").then((m) => m.compactDraft(ctx)) })]),
  "session.mark": Object.freeze([row("handoff", "handoff-end", { run: (ctx) => import("./handoff/steps.mjs").then((m) => m.endStamp(ctx)) })]),
});

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
// `/<plugin>:handoff save|pin|unpin` on Claude Code, `$<package>-handoff save|pin|unpin` on Codex: the typed prompts the hook sees.
const HANDOFF_TYPED = new RegExp(`^\\s*(?:/${esc(PRODUCT.plugin)}:handoff|\\$${esc(PRODUCT.package)}-handoff)\\s+(save|pin|unpin)\\s*$`, "i");

export const PACK_TYPED_HANDLERS = Object.freeze([
  Object.freeze({
    name: "handoff-typed",
    own: false,
    match: (prompt, _host, source) => source?.typed !== false && HANDOFF_TYPED.test(String(prompt ?? "")),
    run: (ctx) => import("./handoff/typed.mjs").then((m) => m.runTyped(ctx, HANDOFF_TYPED.exec(String(ctx.input?.prompt ?? ""))?.[1]?.toLowerCase())),
  }),
]);
