// prompt.submit: the typed-handler phase, then the core row (packs-2 P0.1a). The core body is the dispatcher's old prompt.submit
// case, moved here unchanged except for `ctx.suppress` (below) and the typed handler's answer joining the output.
//
// Typed handlers (step-table.mjs TYPED_HANDLERS) run first, in order; the first that claims the prompt runs, and once its run has succeeded ctx.suppress is set. Core
// treats suppress exactly as it treats a typed /mode: the extractor gets an empty prompt and capturePrompt does not run, so a
// pack's command ("/plan approve ...") is neither captured nor extracted as a correction.

import { PHASES } from "../step-table.mjs";

/**
 * The handlers in the order they are asked: the phase's own (the handoff's typed command), the packs' (the plan's typed commands first), and an
 * observer (`observer: true`, one that never claims: the skill log's) LAST, so a first-party typed command claims its prompt before any observer
 * sees it (a claimed prompt ends the loop: no observer counts, hashes or stores it).
 */
export function orderedHandlers(phaseHandlers, packHandlers) {
  return [...phaseHandlers.filter((h) => !h.observer), ...packHandlers, ...phaseHandlers.filter((h) => h.observer)];
}

/** The whole event: the prompt's source (once: the verdict is a per-call object), the typed handlers, then the core row. */
export async function runPromptSubmit(ctx) {
  const { promptSource } = await import("../prompt-source.mjs");
  ctx.source = promptSource(ctx.input, { host: ctx.host });
  ctx.suppress = false;
  ctx.typedOut = null;
  const prompt = String(ctx.input?.prompt ?? "");
  // (a pack handler that cannot load leaves the old handler list: the prompt goes the old way)
  let packHandlers = [];
  try {
    packHandlers = await (await import("./pack-typed.mjs")).packTypedHandlers();
  } catch {
    packHandlers = [];
  }
  for (const h of orderedHandlers(PHASES["prompt.submit"].typedHandlers, packHandlers)) {
    // The plugin's copy leaves a handler to ad's own entry when that entry runs its step (own or not: the entry decides, not the handler).
    if (await ctx.pluginSkips(h.name, ctx.host)) continue;
    let claims = false;
    try {
      claims = Boolean(await h.match(prompt, ctx.host, ctx.source, Object.freeze({ input: ctx.input, env: process.env, host: ctx.host, plugin: ctx.plugin === true, now: Date.now() })));
    } catch {
      claims = false;
    }
    if (!claims) continue;
    // The claim is consumed either way (one handler per prompt); the prompt is held back from capture only when the handler's run succeeded.
    try {
      const out = await h.run(ctx);
      ctx.suppress = true;
      ctx.typedOut = out ?? null;
      // `{ block }` is USER-ONLY output for first-party typed handlers (the plan's status shows the approve code): the prompt is blocked and `reason` is
      // shown to the user, not given to the model (nothing of it is captured, extracted or recalled either). On Claude Code a block reason is
      // user-only; where that is not verified (Codex) a handler must not put anything the model must not see in it (plan/approve-hook.mjs).
      if (typeof out?.block === "string" && out.block) {
        ctx.print({ decision: "block", reason: out.block });
        return 0;
      }
    } catch {
      // a failed handler leaves the prompt to the old path
    }
    break;
  }
  return PHASES["prompt.submit"].core.run(ctx);
}

/** The core row: what the dispatcher did for every prompt before the tables. */
export async function promptSubmit(ctx) {
  const { input, host, hostFlag, plugin, source, pluginSkips, quietly, projectDir, print, context } = ctx;
  // Work modes (hooks/work-mode.mjs): the entry that captures this prompt owns them (one
  // context line, never two). A typed /mode is answered here; otherwise the user's own
  // words may name a mode for this session.
  let modeOut = null;
  let modeCmd = false;
  if (!(await pluginSkips("user-prompt-extract", host))) {
    modeOut = await quietly(async () => {
      const WM = await import("../work-mode.mjs");
      const prompt = String(input?.prompt ?? "");
      let bare = false;
      if (host === "claude" && WM.modeCommand(prompt, host) === null && WM.looksBareMode(prompt)) bare = (await import("../remember.mjs")).bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: "mode" });
      modeCmd = WM.modeCommand(prompt, host, { bare }) !== null;
      const { isGeneratedPrompt } = await import("../generated-prompts.mjs");
      return WM.promptStep({ prompt, session: input?.session_id ?? null, host, typed: Boolean(source?.typed), generated: isGeneratedPrompt(prompt), bare, cwd: projectDir(input, host) });
    });
  }
  // A typed remember (L3, D21): saved once, in use at once, with a receipt. The plugin's
  // copy never passes it through; ad's own Claude Code entries leave it to the
  // plugin (the command is the plugin's); on Codex the entry that captures saves it.
  const { bareRememberIsOurs, looksBare, rememberText } = await import("../remember.mjs");
  let remember = rememberText(input?.prompt, host);
  // The short /remember, when it can only be the plugin's command.
  if (remember === null && host === "claude" && looksBare(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined })) remember = rememberText(input.prompt, host, { bare: true });
  // A typed forget or restore (L5): the same forms and the same owner as remember.
  const { memoryVerb, bareVerb } = await import("../remember.mjs");
  let verbCmd = remember === null ? memoryVerb(input?.prompt, host) : null;
  if (remember === null && !verbCmd && host === "claude" && bareVerb(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: bareVerb(input.prompt) })) verbCmd = memoryVerb(input.prompt, host, { bare: true });
  // A typed recall (plan L6): answered here like remember and forget, by the same owner.
  const RC = await import("../../memory/recall-command.mjs");
  let recallCmd = remember === null && !verbCmd ? RC.recallTopic(input?.prompt, host) : null;
  if (recallCmd === null && remember === null && !verbCmd && host === "claude" && RC.looksBareRecall(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: "recall" })) recallCmd = RC.recallTopic(input.prompt, host, { bare: true });
  const { contextHost } = await import("../host-capabilities.mjs");
  const recallHost = contextHost(input, { flag: hostFlag, plugin });
  let receipt = null;
  if (recallCmd !== null && (plugin || host !== "claude")) {
    receipt = await quietly(async () => {
      if (recallHost === "unknown") return null;
      const { hookProjectKeys } = await import("../../memory/scope.mjs");
      const { db } = await import("../../memory/episodic.mjs");
      const { ownVersion } = await import("../../memory/own-version.mjs");
      const handle = await db();
      if (!handle) return null;
      const keys = await hookProjectKeys(String(projectDir(input, host) || process.cwd())).catch(() => []);
      const a = await RC.answerRecall(handle, { keys, topic: recallCmd, sessionId: input?.session_id ?? null, host, version: ownVersion(), plugin });
      return { systemMessage: a.systemMessage ?? undefined, context: a.context };
    });
  }
  if (verbCmd && (plugin || host !== "claude")) {
    receipt = await quietly(async () => {
      const { ownVersion } = await import("../../memory/own-version.mjs");
      const r = await (await import("../memory-command.mjs")).runMemoryVerb({ ...verbCmd, input, source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() });
      return r?.receipt ?? null;
    });
  }
  if (remember !== null && (plugin || host !== "claude")) {
    const R = await import("../remember.mjs");
    const { ownVersion } = await import("../../memory/own-version.mjs");
    // The extractor goes to an older ad's entry, which would capture the prompt too: one capture, its.
    if (plugin && (await pluginSkips("user-prompt-extract", host)) && !(await R.adEntriesKnowRemember())) receipt = R.rememberReceipt({ text: remember, why: R.OLDER_AD, host });
    else receipt = (await R.captureRemember({ text: remember, input, source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() })).receipt;
  }
  if (!(await pluginSkips("user-prompt-extract", host))) {
    // L5: what the user's prompt teaches goes through the capture library (screen,
    // L4a's extractor, dedupe, the store or the journal); the older extractor keeps only
    // the previous assistant turn's notes (no double capture).
    if (remember === null && !verbCmd && recallCmd === null && !receipt && !modeCmd && !ctx.suppress) {
      receipt = await quietly(async () => {
        const { capturePrompt, captureReceipt } = await import("../../memory/capture-prompt.mjs");
        const r = await capturePrompt(input, { source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()) });
        // Text held back by the screen, or holding a secret, stays out without a word (the user didn't ask to save it).
        if (!["pending", "provisional", "journal", "repeat", "deleted-before"].includes(r.status)) return null;
        const { PRODUCT, pinnedCommand } = await import("../../product.mjs");
        const { ownVersion } = await import("../../memory/own-version.mjs");
        const v = ownVersion();
        const line = captureReceipt({ ...r, review: v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review`, terminalRemember: v ? pinnedCommand("remember", v) : `npx -y ${PRODUCT.package} remember`, product: PRODUCT.displayName, forget: plugin ? `/${PRODUCT.plugin}:forget` : `${v ? pinnedCommand("forget", v) : `npx -y ${PRODUCT.package} forget`}`, remember: `/${PRODUCT.plugin}:remember` });
        return line ? { systemMessage: line, context: null } : null;
      });
    }
    const { userPromptExtract } = await import("../user-prompt-extract.mjs");
    // A remember's words were saved above: the extractor doesn't see them (no double capture).
    await userPromptExtract(remember !== null || verbCmd || recallCmd !== null || modeCmd || ctx.suppress ? { ...input, prompt: "" } : input, { source, print: false, userHandled: true });
    // The session-end learning loop (src/wrapup/): the session's counters, the typed
    // /wrap-up command. One small file; no model, no store, no network.
    if (remember === null && !verbCmd && recallCmd === null) {
      const wrap = await quietly(async () => (await import("../../wrapup/hooks.mjs")).promptStep({ input, source, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
      if (wrap?.systemMessage) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${wrap.systemMessage}` : wrap.systemMessage, context: receipt?.context ?? null };
    }
    // The agent's hides and forget requests, once, on the next typed Claude Code prompt.
    if (host === "claude" && source?.typed) {
      const notice = await quietly(async () => {
        const { ownVersion } = await import("../../memory/own-version.mjs");
        return (await import("../memory-command.mjs")).agentActionsNotice({ cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() });
      });
      if (notice) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${notice}` : notice, context: receipt?.context ?? null };
    }
  }
  if (modeOut?.systemMessage) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${modeOut.systemMessage}` : modeOut.systemMessage, context: receipt?.context ?? null };
  // A typed handler's answer (the typedHandlers phase, runPromptSubmit): its line and context join the output like the mode's.
  if (ctx.typedOut?.systemMessage) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${ctx.typedOut.systemMessage}` : ctx.typedOut.systemMessage, context: receipt?.context ?? null };
  const parts = receipt?.context ? [receipt.context] : [];
  if (modeOut?.context) parts.push(modeOut.context);
  if (ctx.typedOut?.context) parts.push(ctx.typedOut.context);
  // F3: the user's own skills that fit the prompt, from the opt-in index only (no index, one stat).
  if (source?.typed !== false) parts.push(await quietly(async () => (await import("../flows-skill-hints.mjs")).skillHintContext(input)));
  // Prompt-time recall (plan L6): only into a host that honours it, named by a positive
  // signal; a typed recall already answered.
  if (recallHost !== "unknown" && recallCmd === null && !(await pluginSkips("query-retrieve", host))) {
    parts.push(await quietly(async () => (await import("../../query-retrieve.mjs")).queryRetrieveContext(input, { cwd: projectDir(input, host) || undefined })));
  }
  print({ ...(receipt?.systemMessage ? { systemMessage: receipt.systemMessage } : {}), ...context("UserPromptSubmit", parts.filter(Boolean).join("\n\n")) });
  return 0;
}
