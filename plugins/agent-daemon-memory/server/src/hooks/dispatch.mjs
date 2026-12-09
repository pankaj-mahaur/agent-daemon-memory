// The hook dispatcher's body (plan L2; bin/hook.mjs is its thin process wrapper): one
// entry for every host and event. Events (hooks/routes.mjs maps host events to them):
// tool.before, tool.after, prompt.submit, session.start, session.end, session.mark, stop, pre.compact, subagent.stop.
// Each loads only what it needs (dynamic imports): the tool.before path reads the rules
// snapshot and the matcher, never the memory store, to stay near node's own start-up.
// This dispatcher serves memory events only; any other event answers {}.
//
// plugin: run as the agent-daemon-memory plugin's hook: a step passes through when ad's
// own entry in Claude Code's settings runs it, so nothing is captured or injected twice.
// memoryOnly (the launcher's --memory-only): a step passes through when an older `ad …`
// entry runs it and `ad` resolves on this hook's PATH.
//
// Never throws, never exits, never reads stdin: the payload comes in, the exact bytes a
// host would read on stdout come back (`text`), with `output` their JSON. tool.before
// answers ask when it can't check a call that a rule may cover. The dispatcher never
// migrates the store; jobs that need it run detached.
//
// In process it sets AD_HOOK_HOST, AD_HOOK_NO_MIGRATE and AD_HOOK_EVENT for the call (the
// modules it loads read them) and puts the caller's values back after. Calls are serialized
// on a module promise chain, so overlapping callers never see each other's values.

// Loaded when needed (no static import): a module that fails to load reaches tool.before's
// last resort, which decides while rules are active (L7 D10), instead of failing the start.
const io = () => import("./io.mjs");

// ad's tool.before entry has a 5 s limit and fails open: a check still running near it is
// about to be stopped by the host and the call to run unchecked. Logged first (unref'd: it
// never keeps a finished hook alive), so doctor can count it.
const CHECK_SLOW_MS = 4500;

// The verify engine's run command (plugin copy, launcher verb, npx), as typed in a shell.
const VERIFY_RUN = /\bverify(?:\.mjs)?["']?\s+run\b/;

const ENV_KEYS = ["AD_HOOK_HOST", "AD_HOOK_NO_MIGRATE", "AD_HOOK_EVENT"];
let queue = Promise.resolve();

/**
 * Run one hook event in process.
 * @param {string} event
 * @param {object|string|Buffer} [input]  The host's payload: an object, or the raw stdin text.
 * @param {{host?: string|null, plugin?: boolean, memoryOnly?: boolean, stdout?: {write(s: string): unknown}, over?: boolean}} [opts]
 *   stdout: also write the text there. over: the raw payload was cut at the read cap (bin/hook.mjs).
 * @returns {Promise<{code: 0, output: object, text: string}>}
 */
/** Resolves once every dispatchHook call made so far has finished (closeHooks waits on it). */
export const dispatchesSettled = () => queue;

export function dispatchHook(event, input = {}, opts = {}) {
  const run = queue.then(() => dispatchOne(event, input, opts));
  queue = run.catch(() => {});
  return run;
}

async function dispatchOne(event, input = {}, { host: hostFlag = null, plugin = false, memoryOnly = false, stdout = null, over = false } = {}) {
  const launched = Boolean(memoryOnly);
  event = String(event ?? "");
  const text = typeof input === "string" ? input : Buffer.isBuffer(input) ? input.toString("utf8") : JSON.stringify(input ?? {});
  const saved = ENV_KEYS.map((k) => [k, process.env[k]]);
  // hooks/io.mjs adapts input and output to Codex-protocol hosts by this variable.
  if (hostFlag) process.env.AD_HOOK_HOST = hostFlag;
  // A hook never migrates the memory store (memory/sqlite.mjs open, memory/no-migrate.mjs);
  // jobs it starts detached run without these (hooks/detached.mjs jobEnv).
  process.env.AD_HOOK_NO_MIGRATE = "1";
  process.env.AD_HOOK_EVENT = event.slice(0, 40);
  const chunks = [];
  let slow = null;

  const log = async (message) => {
    try {
      (await import("./hook-log.mjs")).hookLog(event, message);
    } catch {
      // the log is best-effort
    }
  };
  const print = (obj) => chunks.push(JSON.stringify(obj ?? {}));
  const context = (hostEvent, text) => (text ? { hookSpecificOutput: { hookEventName: hostEvent, additionalContext: text } } : {});
  const quietly = async (fn) => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };

  // The plugin's copy of a step passes through when ad's own entry runs it (ad init).
  // The plugin's copy of a step passes through when ad's own entry runs it (ad init). The
  // launcher's (memoryOnly) passes through when an older `ad …` entry runs it and `ad`
  // resolves on this hook's PATH: install judged it dead from its own shell's PATH, which can
  // differ from the host's (ad under another Node), and that must never capture twice.
  async function pluginSkips(step, host) {
    if (plugin && host === "claude") {
      const { adStepInClaudeSettings, OWN_ONLY_STEPS } = await import("./routes.mjs");
      return adStepInClaudeSettings(step, { ownOnly: OWN_ONLY_STEPS.includes(step) });
    }
    if (!plugin && launched && (host === "claude" || host === "codex")) {
      const { legacyRunsStep } = await import("./routes.mjs");
      return legacyRunsStep(step, { host });
    }
    return false;
  }

  /** The project folder: Claude Code's CLAUDE_PROJECT_DIR (only there: elsewhere it is an outer session's), else the payload's cwd. */
  const projectDir = (input, host) => (host === "claude" ? process.env.CLAUDE_PROJECT_DIR : null) || input?.cwd || null;

  // tool.before (L7 D5, D10; fail-open since 28 Nov 2026): the whole payload. When the check
  // itself breaks — an unreadable payload, rules that can't be read or trusted while
  // guards.active exists, an internal error — the call runs: the failure goes to the hook
  // log (doctor counts it) and, while rules are active, the user gets a notice that the call
  // ran unchecked. Only a check that ran and matched (a rule, self-protection) asks or stops.
  async function toolBeforeMain() {
    const { input, raw, why } = (await io()).parseWhole(text, { over });
    const { hostOf } = await import("./host-capabilities.mjs");
    const host = input ? hostOf(input, { flag: hostFlag }) : hostOf(/"turn_id"\s*:/.test(raw) ? { turn_id: "?" } : {}, { flag: hostFlag });
    const tb = await import("./tool-before.mjs");
    const failed = async (reason, payload) => {
      const { loadGuards, readActive } = await import("./guards.mjs");
      const g = loadGuards();
      const active = readActive();
      // Only a current snapshot the sentinel vouches for decides "no active rules" (fewer rules
      // or another store defers to the sentinel, as toolBefore's backstop does).
      return tb.failOpen(payload, { host, snapshot: tb.failSnapshot(g, active), rulesExist: Boolean(active), why: reason });
    };
    let out = null;
    let warning = null;
    let checkFail = null;
    let spOff = false;
    if (!input) {
      await log(`couldn't read a call (it ran unchecked): ${why}`);
      out = await failed("couldn't read this call");
    } else {
      let selfProtect = null;
      try {
        // Self-protection first, loaded only when the text needs it (D12 fast path).
        selfProtect = tb.selfProtectTriggered(input) ? (await import("./self-protect.mjs")).selfProtect(input, { host, onOff: () => (spOff = true) }) : null;
        out = tb.toolBefore(input, { host, onWarning: (w) => (warning = w), onCheckFail: (w) => (checkFail = w), selfProtect });
        // Work mode read-only (hooks/work-mode.mjs): an ask before a write, only when nothing
        // else decided. It never relaxes a rule's or self-protection's decision.
        if (!out) {
          try {
            const WM = await import("./work-mode.mjs");
            const why = WM.readOnlyReason(input, tb.callText(input), { host });
            if (why) {
              const { toolDecision } = await import("./host-capabilities.mjs");
              out = toolDecision("ask", { host, permissionMode: input?.permission_mode, reason: why, notice: null });
            }
          } catch (err) {
            await log(`couldn't read the work mode: ${err?.message ?? err}`);
          }
        }
        // A `tmux new -s <name>` that runs without an ask: recorded before it runs, so keys sent
        // to that session later aren't asked about (D12b). Not recorded → they ask.
        if (!out && /\btmux\b/.test(tb.callText(input))) {
          try {
            (await import("./self-protect.mjs")).recordTmuxSessions(input, { host });
          } catch (err) {
            await log(`couldn't record a tmux session: ${err?.message ?? err}`);
          }
        }
      } catch (err) {
        await log(`couldn't check a call against the rules (it ran unchecked): ${err?.message ?? err}`);
        out = await failed("couldn't check this call against your rules", input);
        // Self-protection ran and decided before the rules failed: its decision stands.
        if (selfProtect) out = tb.selfProtectDecision(selfProtect, input, host);
      }
    }
    // A `verify run` starting in the agent's shell: bind this session to it, so the run state
    // carries the session the guard looks up (hosts whose command text can't name it).
    if (input && /^(?:Bash|PowerShell|shell|exec_command)$/.test(String(input.tool_name ?? "")) && VERIFY_RUN.test(tb.callText(input)) && input.session_id && !out?.hookSpecificOutput?.permissionDecision) {
      try {
        (await import("../verify/state.mjs")).bindSession(projectDir(input, host) || input.cwd, input.session_id);
      } catch (err) {
        await log(`couldn't bind the verify run to this session: ${err?.message ?? err}`);
      }
    }
    // The trust guard (verify), when no rule or self-protection decided: asks only, fails open.
    if (input && !out?.hookSpecificOutput?.permissionDecision) {
      try {
        const G = await import("../verify/guard.mjs");
        if (G.guardApplies(input)) {
          const g = await G.verifyGuard(input, { host, cwd: projectDir(input, host) });
          if (g) out = { ...(out ?? {}), ...g, ...(out?.systemMessage && g.systemMessage ? { systemMessage: `${out.systemMessage}\n${g.systemMessage}` } : {}) };
        }
      } catch (err) {
        await log(`verify guard failed (the call ran unasked): ${err?.message ?? err}`);
      }
    }
    // The user switched self-protection off (`protect off`): the check made no decision for this call.
    if (spOff) await log("self-protect: off");
    if (checkFail) await log(`couldn't check a call (it ran unchecked): ${checkFail}`);
    if (warning) await log(warning);
    if (out) print(out);
    return 0;
  }

  // The plugin's PreToolUse entry (the edit tools and the shell): self-protection, then the trust guard. The rules check
  // stays the setup entry's, and so does self-protection when that entry is installed: both pass through when setup's
  // `rules-check` entry runs (D21), so nothing runs twice. A plugin-only install has no other entry, so without this its
  // shell and file tools would reach no check at all. Fails open, like the setup entry (a failure goes to the hook log).
  async function pluginGuardMain() {
    try {
      const { input } = (await io()).parseWhole(text, { over });
      if (!input) return print({}), 0;
      const { hostOf } = await import("./host-capabilities.mjs");
      const host = hostOf(input, { flag: hostFlag });
      let out = null;
      try {
        const tb = await import("./tool-before.mjs");
        if (tb.selfProtectTriggered(input) && !(await pluginSkips("rules-check", host))) {
          let spOff = false;
          const sp = (await import("./self-protect.mjs")).selfProtect(input, { host, onOff: () => (spOff = true) });
          if (spOff) await log("self-protect: off");
          if (sp) out = tb.selfProtectDecision(sp, input, host);
        }
      } catch (err) {
        await log(`self-protection failed in the plugin's entry (the call ran unchecked): ${err?.message ?? err}`);
      }
      const G = await import("../verify/guard.mjs");
      if (!out && G.guardApplies(input)) out = await G.verifyGuard(input, { host, cwd: projectDir(input, host), shell: false, skip: () => pluginSkips(G.GUARD_STEP, host) });
      print(out ?? {});
    } catch (err) {
      await log(`verify guard failed (the call ran unasked): ${err?.message ?? err}`);
      print({});
    }
    return 0;
  }

  async function main() {
    if (event === "tool.before" && plugin) return pluginGuardMain();
    if (event === "tool.before") {
      slow = setTimeout(() => void log(`timed out: the rules check was still running after ${CHECK_SLOW_MS / 1000} s; at its time limit the call runs unchecked`), CHECK_SLOW_MS).unref();
      try {
        return await toolBeforeMain();
      } catch (err) {
        // Even the failure path broke: the call runs (fail-open), logged for doctor.
        await log(`tool.before failed (it ran unchecked): ${err?.message ?? err}`);
        print({});
        return 0;
      }
    }
    const input = (await io()).parseJson(over ? text.slice(0, 1024 * 1024) : text);
    const { hostOf } = await import("./host-capabilities.mjs");
    const host = hostOf(input, { flag: hostFlag });

    switch (event) {
      case "tool.after": {
        const name = String(input?.tool_name ?? "");
        // CronCreate and ScheduleWakeup prompts come back later as if typed: remember them.
        if (name === "CronCreate" || name === "ScheduleWakeup") {
          if (!(await pluginSkips("scheduled-hashes", host))) {
            const { recordScheduled } = await import("./prompt-source.mjs");
            recordScheduled(input?.tool_input?.prompt, { session: input?.session_id ?? null, kind: "scheduled" });
          }
        }
        // The opt-in verify recorder: a test run's exit code and counts, never its output.
        if (name === "Bash") {
          await quietly(async () => {
            const R = await import("../verify/recorder.mjs");
            if (R.isTestRun(input) && !(await pluginSkips(R.RECORDER_STEP, host))) await R.recordBash(input, { cwd: projectDir(input, host) || input?.cwd });
          });
        }
        print({});
        return 0;
      }
      case "subagent.stop": {
        if (!(await pluginSkips("subagent-hashes", host))) {
          const { recordScheduled } = await import("./prompt-source.mjs");
          recordScheduled(input?.last_assistant_message, { session: input?.session_id ?? null, kind: "subagent" });
        }
        print({});
        return 0;
      }
      case "prompt.submit": {
        const { promptSource } = await import("./prompt-source.mjs");
        const source = promptSource(input, { host });
        // Work modes (hooks/work-mode.mjs): the entry that captures this prompt owns them (one
        // context line, never two). A typed /mode is answered here; otherwise the user's own
        // words may name a mode for this session.
        let modeOut = null;
        let modeCmd = false;
        if (!(await pluginSkips("user-prompt-extract", host))) {
          modeOut = await quietly(async () => {
            const WM = await import("./work-mode.mjs");
            const prompt = String(input?.prompt ?? "");
            let bare = false;
            if (host === "claude" && WM.modeCommand(prompt, host) === null && WM.looksBareMode(prompt)) bare = (await import("./remember.mjs")).bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: "mode" });
            modeCmd = WM.modeCommand(prompt, host, { bare }) !== null;
            const { isGeneratedPrompt } = await import("./generated-prompts.mjs");
            return WM.promptStep({ prompt, session: input?.session_id ?? null, host, typed: Boolean(source?.typed), generated: isGeneratedPrompt(prompt), bare, cwd: projectDir(input, host) });
          });
        }
        // A typed remember (L3, D21): saved once, pending, with a receipt. The plugin's
        // copy never passes it through; ad's own Claude Code entries leave it to the
        // plugin (the command is the plugin's); on Codex the entry that captures saves it.
        const { bareRememberIsOurs, looksBare, rememberText } = await import("./remember.mjs");
        let remember = rememberText(input?.prompt, host);
        // The short /remember, when it can only be the plugin's command.
        if (remember === null && host === "claude" && looksBare(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined })) remember = rememberText(input.prompt, host, { bare: true });
        // A typed forget or restore (L5): the same forms and the same owner as remember.
        const { memoryVerb, bareVerb } = await import("./remember.mjs");
        let verbCmd = remember === null ? memoryVerb(input?.prompt, host) : null;
        if (remember === null && !verbCmd && host === "claude" && bareVerb(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: bareVerb(input.prompt) })) verbCmd = memoryVerb(input.prompt, host, { bare: true });
        // A typed recall (plan L6): answered here like remember and forget, by the same owner.
        const RC = await import("../memory/recall-command.mjs");
        let recallCmd = remember === null && !verbCmd ? RC.recallTopic(input?.prompt, host) : null;
        if (recallCmd === null && remember === null && !verbCmd && host === "claude" && RC.looksBareRecall(input?.prompt) && bareRememberIsOurs({ cwd: projectDir(input, host) || undefined, name: "recall" })) recallCmd = RC.recallTopic(input.prompt, host, { bare: true });
        const { contextHost } = await import("./host-capabilities.mjs");
        const recallHost = contextHost(input, { flag: hostFlag, plugin });
        let receipt = null;
        if (recallCmd !== null && (plugin || host !== "claude")) {
          receipt = await quietly(async () => {
            if (recallHost === "unknown") return null;
            const { hookProjectKeys } = await import("../memory/scope.mjs");
            const { db } = await import("../memory/episodic.mjs");
            const { ownVersion } = await import("../memory/own-version.mjs");
            const handle = await db();
            if (!handle) return null;
            const keys = await hookProjectKeys(String(projectDir(input, host) || process.cwd())).catch(() => []);
            const a = await RC.answerRecall(handle, { keys, topic: recallCmd, sessionId: input?.session_id ?? null, host, version: ownVersion(), plugin });
            return { systemMessage: a.systemMessage ?? undefined, context: a.context };
          });
        }
        if (verbCmd && (plugin || host !== "claude")) {
          receipt = await quietly(async () => {
            const { ownVersion } = await import("../memory/own-version.mjs");
            const r = await (await import("./memory-command.mjs")).runMemoryVerb({ ...verbCmd, input, source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() });
            return r?.receipt ?? null;
          });
        }
        if (remember !== null && (plugin || host !== "claude")) {
          const R = await import("./remember.mjs");
          const { ownVersion } = await import("../memory/own-version.mjs");
          // The extractor goes to an older ad's entry, which would capture the prompt too: one capture, its.
          if (plugin && (await pluginSkips("user-prompt-extract", host)) && !(await R.adEntriesKnowRemember())) receipt = R.rememberReceipt({ text: remember, saved: false, why: R.OLDER_AD, version: ownVersion(), host });
          else receipt = (await R.captureRemember({ text: remember, input, source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() })).receipt;
        }
        if (!(await pluginSkips("user-prompt-extract", host))) {
          // L5: what the user's prompt teaches goes through the capture library (screen,
          // L4a's extractor, dedupe, the store or the journal); the older extractor keeps only
          // the previous assistant turn's notes (no double capture).
          if (remember === null && !verbCmd && recallCmd === null && !receipt && !modeCmd) {
            receipt = await quietly(async () => {
              const { capturePrompt, captureReceipt } = await import("../memory/capture-prompt.mjs");
              const r = await capturePrompt(input, { source, host, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()) });
              if (!["pending", "provisional", "journal", "quarantined", "said-again", "repeat", "refused-secret", "deleted-before"].includes(r.status)) return null;
              const { PRODUCT, pinnedCommand } = await import("../product.mjs");
              const { ownVersion } = await import("../memory/own-version.mjs");
              const v = ownVersion();
              const line = captureReceipt({ ...r, review: v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review`, terminalRemember: v ? pinnedCommand("remember", v) : `npx -y ${PRODUCT.package} remember`, product: PRODUCT.displayName, forget: plugin ? `/${PRODUCT.plugin}:forget` : `${v ? pinnedCommand("forget", v) : `npx -y ${PRODUCT.package} forget`}`, remember: `/${PRODUCT.plugin}:remember` });
              return line ? { systemMessage: line, context: null } : null;
            });
          }
          const { userPromptExtract } = await import("./user-prompt-extract.mjs");
          // A remember's words were saved above: the extractor doesn't see them (no double capture).
          await userPromptExtract(remember !== null || verbCmd || recallCmd !== null || modeCmd ? { ...input, prompt: "" } : input, { source, print: false, userHandled: true });
          // The session-end learning loop (src/wrapup/): the session's counters, an end phrase, the typed
          // /wrap-up command. One small file; no model, no store, no network.
          if (remember === null && !verbCmd && recallCmd === null) {
            const wrap = await quietly(async () => (await import("../wrapup/hooks.mjs")).promptStep({ input, source, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
            if (wrap?.systemMessage) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${wrap.systemMessage}` : wrap.systemMessage, context: receipt?.context ?? null };
          }
          // The agent's hides and forget requests, once, on the next typed Claude Code prompt.
          if (host === "claude" && source?.typed) {
            const notice = await quietly(async () => {
              const { ownVersion } = await import("../memory/own-version.mjs");
              return (await import("./memory-command.mjs")).agentActionsNotice({ cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), version: ownVersion() });
            });
            if (notice) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${notice}` : notice, context: receipt?.context ?? null };
          }
        }
        if (modeOut?.systemMessage) receipt = { systemMessage: receipt?.systemMessage ? `${receipt.systemMessage}\n${modeOut.systemMessage}` : modeOut.systemMessage, context: receipt?.context ?? null };
        const parts = receipt?.context ? [receipt.context] : [];
        if (modeOut?.context) parts.push(modeOut.context);
        // F3: the user's own skills that fit the prompt, from the opt-in index only (no index, one stat).
        if (source?.typed !== false) parts.push(await quietly(async () => (await import("./flows-skill-hints.mjs")).skillHintContext(input)));
        // Prompt-time recall (plan L6): only into a host that honours it, named by a positive
        // signal; a typed recall already answered.
        if (recallHost !== "unknown" && recallCmd === null && !(await pluginSkips("query-retrieve", host))) {
          parts.push(await quietly(async () => (await import("../query-retrieve.mjs")).queryRetrieveContext(input, { cwd: projectDir(input, host) || undefined })));
        }
        print({ ...(receipt?.systemMessage ? { systemMessage: receipt.systemMessage } : {}), ...context("UserPromptSubmit", parts.filter(Boolean).join("\n\n")) });
        return 0;
      }
      case "session.start": {
        // The plugin, before any skip (L3, D19): the env-file marker, its dists entry, the setup line.
        let pluginNote = null;
        if (plugin && host === "claude") {
          pluginNote = await quietly(async () => {
            const os = await import("node:os");
            const { adRoot } = await import("../ad-root.mjs");
            const { ownVersion } = await import("../memory/own-version.mjs");
            const { pluginSessionStart } = await import("./plugin-session.mjs");
            return pluginSessionStart({ input, home: os.homedir(), root: adRoot(), version: ownVersion() });
          });
        }
        // The wrap-up queue's line (src/wrapup/): ours alone, so it is shown even when ad's entry runs the rest.
        const wrapupLine = async (cwd) => {
          const attended = host === "claude" && process.env.CLAUDE_CODE_ENTRYPOINT !== "sdk-cli" && process.env.CLAUDE_CODE_SESSION_ATTENDED !== "0" && process.env.AD_WORKER !== "1" && !process.env.CLAUDE_CODE_CHILD_SESSION;
          if (!attended) return null;
          return quietly(async () => {
            const { ownVersion } = await import("../memory/own-version.mjs");
            return (await import("../wrapup/hooks.mjs")).startLines({ input, cwd, env: process.env, version: ownVersion() });
          });
        };
        if (plugin && (await pluginSkips("session-start", host))) {
          const line = await wrapupLine(String(input?.cwd || projectDir(input, host) || process.cwd()));
          const both = [pluginNote, line].filter(Boolean).join("\n");
          print(both ? { systemMessage: both } : {});
          return 0;
        }
        // L7 (D3): the rules snapshot's refresh, detached through the launcher, while rules may exist.
        await quietly(async () => (await import("./guards-refresh-start.mjs")).startGuardsRefresh());
        // The launcher's: an older `ad session-start` that runs here injects the context (after the refresh).
        if (!plugin && (await pluginSkips("session-start", host))) {
          print({});
          return 0;
        }
        const path = await import("node:path");
        const { runSessionStart } = await import("../session-start.mjs");
        const cwd = String(input?.cwd || projectDir(input, host) || process.cwd());
        // Codex (L3, D22): the marker setup put in config.toml is gone → say how to put it back.
        let systemMessage;
        if (hostFlag === "codex") {
          systemMessage = await quietly(async () => {
            const { adRoot } = await import("../ad-root.mjs");
            const gone = (await import("../memory/codex-marker.mjs")).codexMarkerMissing(adRoot());
            if (!gone) return undefined;
            const { PRODUCT, pinnedCommand } = await import("../product.mjs");
            const cmd = gone.version ? pinnedCommand("setup --host codex", gone.version) : `npx -y ${PRODUCT.package} setup --host codex`;
            return `${PRODUCT.displayName}: AD_TOOL_SHELL is gone from ${gone.file}, so Codex's agent shell isn't marked any more. Run ${cmd} in your own terminal.`;
          });
        }
        // L5: new learnings from the user's prompts wait for review (daily, then weekly). Only a
        // Claude Code session someone attends: a headless run, ad's worker or a child session
        // would use up the day's reminder unseen.
        const attended = host === "claude" && process.env.CLAUDE_CODE_ENTRYPOINT !== "sdk-cli" && process.env.CLAUDE_CODE_SESSION_ATTENDED !== "0" && process.env.AD_WORKER !== "1" && !process.env.CLAUDE_CODE_CHILD_SESSION;
        const reminder = !attended ? null : await quietly(async () => {
          const ep = await import("../memory/episodic.mjs");
          const store = await ep.db();
          if (!store) return null;
          const { slugCollides } = await import("../memory/safety.mjs");
          if (slugCollides(store, ep.projectSlug(path.resolve(cwd)), path.resolve(cwd))) return null;
          const { projectIdOf } = await import("../memory/projects.mjs");
          const { PRODUCT, pinnedCommand } = await import("../product.mjs");
          const { ownVersion } = await import("../memory/own-version.mjs");
          const v = ownVersion();
          const projectId = projectIdOf(path.resolve(cwd));
          return (await import("../memory/reminder.mjs")).reviewReminder(store, { keys: [ep.projectSlug(path.resolve(cwd)), projectId].filter(Boolean), projectId, product: PRODUCT.displayName, review: v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review` });
        });
        // L8 (design decision 14): once a week, last week's numbers, for the same attended session.
        const weekly = !attended ? null : await quietly(async () => {
          const ep = await import("../memory/episodic.mjs");
          const store = await ep.db();
          if (!store) return null;
          const { hookProjectKeys } = await import("../memory/scope.mjs");
          const keys = await hookProjectKeys(path.resolve(cwd));
          const { idOfKeys } = await import("../memory/projects.mjs");
          const { readRuleEvents } = await import("./rule-events.mjs");
          return (await import("../memory/weekly.mjs")).weeklyLine(store, { keys, projectId: idOfKeys(keys), ruleEvents: () => readRuleEvents() });
        });
        // L7 (D21): daily while rules are paused, for the same attended session.
        const paused = !attended ? null : await quietly(async () => {
          const ep = await import("../memory/episodic.mjs");
          const store = await ep.db();
          if (!store) return null;
          const { projectIdOf } = await import("../memory/projects.mjs");
          const { PRODUCT } = await import("../product.mjs");
          const { adRoot } = await import("../ad-root.mjs");
          const { readSwitch } = await import("./self-protect-switch.mjs");
          return (await import("../memory/reminder.mjs")).pausedReminder(store, { projectId: projectIdOf(path.resolve(cwd)), product: PRODUCT.displayName, selfProtectOff: readSwitch({ root: adRoot() }).off });
        });
        // Self-protection switched off by the user (`protect off`): every session says so (no daily limit, nothing consumed).
        const spNote = await quietly(async () => {
          const { adRoot } = await import("../ad-root.mjs");
          const { PRODUCT } = await import("../product.mjs");
          return (await import("./self-protect-switch.mjs")).offNotice({ root: adRoot(), product: PRODUCT.displayName });
        });
        const message = [systemMessage ?? pluginNote, spNote, reminder, paused, weekly, await wrapupLine(cwd)].filter(Boolean).join("\n");
        // Recall (plan L6): only into a host that honours it, named by a positive signal.
        const { contextHost } = await import("./host-capabilities.mjs");
        const recallHost = contextHost(input, { flag: hostFlag, plugin });
        const review = await quietly(async () => {
          const { PRODUCT, pinnedCommand } = await import("../product.mjs");
          const { ownVersion } = await import("../memory/own-version.mjs");
          const v = ownVersion();
          return v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review`;
        });
        await runSessionStart({ write: (t) => chunks.push(String(t)), cwd, outputJson: true, sessionId: input?.session_id, source: typeof input?.source === "string" ? input.source : null, transcript: input?.transcript_path, systemMessage: message || undefined, host: recallHost === "unknown" ? null : recallHost, recall: recallHost !== "unknown", review });
        return 0;
      }
      case "stop": {
        // Stop steps in order (hooks/stop-steps.mjs): a block from an earlier step (verify) wins the turn.
        if (!(await pluginSkips("wrapup-stop", host))) {
          const cwd = String(input?.cwd || projectDir(input, host) || process.cwd());
          const answer = await quietly(async () => {
            const { ownVersion } = await import("../memory/own-version.mjs");
            return (await import("./stop-steps.mjs")).runStopSteps({ input, cwd, env: process.env, version: ownVersion(), host });
          });
          print(answer ?? {});
          return 0;
        }
        break;
      }
      case "session.mark": {
        // SessionEnd, the wrap-up marker (src/wrapup/hooks.mjs endStep): files only, well inside the host's budget.
        if (!(await pluginSkips("wrapup-mark", host))) await quietly(async () => (await import("../wrapup/hooks.mjs")).endStep({ input, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
        break;
      }
      case "pre.compact": {
        // PreCompact: a snapshot only; this step never blocks a compaction.
        if (!(await pluginSkips("wrapup-snapshot", host))) await quietly(async () => (await import("../wrapup/hooks.mjs")).compactStep({ input, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
        break;
      }
      case "session.end":
        // ad's own dispatcher runs its digest; the memory product's end-of-session work is session.mark.
        break;
    }
    print({});
    return 0;
  }

  try {
    await main();
  } catch (err) {
    await log(`failed: ${err?.message ?? err}`);
    chunks.push("{}");
  } finally {
    if (slow) clearTimeout(slow);
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  const result = chunks.join("");
  let output = {};
  try {
    output = result ? JSON.parse(result) : {};
  } catch {
    output = {};
  }
  if (stdout) stdout.write(result);
  return { code: 0, output, text: result };
}
