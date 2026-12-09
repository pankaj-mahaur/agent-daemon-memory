// The handoff pack's hook step bodies (packs-2 plan 3.2, 4.2). Loaded on demand by the rows in packs/step-rows.mjs.
//   stopDraft      Stop, an `after` row: the facts-only draft (needs 600 ms of the shared deadline; cannot block; its message is dropped)
//   compactDraft   PreCompact: the same draft, source "precompact"
//   endStamp       SessionEnd (session.mark): `endedAt` on this session's draft, files only
// None of them throws, prints or blocks: a draft that cannot be made is simply not made.

import { stampEnded, writeDraft } from "./draft.mjs";

export async function stopDraft(ctx) {
  const input = ctx.input ?? {};
  await writeDraft({ cwd: String(ctx.cwd || input.cwd || process.cwd()), session: input.session_id ?? null, host: ctx.host, source: "stop", env: ctx.env ?? process.env, deadline: ctx.deadline });
  return null;
}

export async function compactDraft(ctx) {
  const input = ctx.input ?? {};
  const cwd = String(input.cwd || ctx.projectDir?.(input, ctx.host) || process.cwd());
  await writeDraft({ cwd, session: input.session_id ?? null, host: ctx.host, source: "precompact", env: process.env, deadline: Date.now() + 2500 });
}

export async function endStamp(ctx) {
  stampEnded({ session: ctx.input?.session_id ?? null, env: process.env });
}
