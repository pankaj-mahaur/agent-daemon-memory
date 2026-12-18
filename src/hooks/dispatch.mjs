// The hook dispatcher's body (plan L2; bin/hook.mjs is its thin process wrapper): one
// entry for every host and event. Events (hooks/routes.mjs maps host events to them):
// tool.before, tool.after, prompt.submit, session.start, session.end, session.mark, stop, pre.compact, subagent.stop.
// Each loads only what it needs (dynamic imports): the tool.before path reads the rules
// snapshot and the matcher, never the memory store, to stay near node's own start-up.
// This dispatcher serves memory events only; any other event answers {}.
//
// The dispatcher is step-driven (hooks/step-table.mjs, packs-2 P0.1a): one table per event, with the bodies that used to sit in this
// file as `core` rows (hooks/core/*.mjs). tool.before, tool.after, subagent.stop, stop, pre.compact and session.mark are row lists;
// prompt.submit (typed handlers, then the core row) and session.start (the core row; pack lines join as a tail hook inside
// runSessionStart) are phases. This file keeps what is common to all of them: payload parsing, the in-process environment, the
// plugin pass-through (`pluginSkips`) and the whole-chain Stop skip.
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
 * @param {{host?: string|null, plugin?: boolean, memoryOnly?: boolean, stdout?: {write(s: string): unknown}, over?: boolean, processStart?: boolean}} [opts]
 *   stdout: also write the text there. over: the raw payload was cut at the read cap (bin/hook.mjs).
 *   processStart: this call is the hook process's one job (bin/hook.mjs), so Stop's shared deadline counts from the process start;
 *   an in-process caller leaves it off and the deadline counts from the call.
 * @returns {Promise<{code: 0, output: object, text: string}>}
 */
/** Resolves once every dispatchHook call made so far has finished (closeHooks waits on it). */
export const dispatchesSettled = () => queue;

export function dispatchHook(event, input = {}, opts = {}) {
  const run = queue.then(() => dispatchOne(event, input, opts));
  queue = run.catch(() => {});
  return run;
}

async function dispatchOne(event, input = {}, { host: hostFlag = null, plugin = false, memoryOnly = false, stdout = null, over = false, processStart = false } = {}) {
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

  async function main() {
    const ctx = { event, text, over, hostFlag, plugin, launched, processStart, log, print, context, quietly, pluginSkips, projectDir, write: (t) => chunks.push(String(t)), input: null, host: null };
    if (event === "tool.before" && plugin) return (await import("./core/tool-before.mjs")).runPluginGuard(ctx);
    if (event === "tool.before") {
      slow = setTimeout(() => void log(`timed out: the rules check was still running after ${CHECK_SLOW_MS / 1000} s; at its time limit the call runs unchecked`), CHECK_SLOW_MS).unref();
      try {
        return await (await import("./core/tool-before.mjs")).runToolBefore(ctx);
      } catch (err) {
        // Even the failure path broke: the call runs (fail-open), logged for doctor.
        await log(`tool.before failed (it ran unchecked): ${err?.message ?? err}`);
        print({});
        return 0;
      }
    }
    const input = (await io()).parseJson(over ? text.slice(0, 1024 * 1024) : text);
    if (event === "stop") await startStopTree(input);
    const { hostOf } = await import("./host-capabilities.mjs");
    const host = hostOf(input, { flag: hostFlag });
    ctx.input = input;
    ctx.host = host;
    const T = await import("./step-table.mjs");

    switch (event) {
      case "prompt.submit":
        return (await import("./core/prompt-submit.mjs")).runPromptSubmit(ctx);
      case "session.start":
        return T.PHASES["session.start"].core.run(ctx);
      case "stop": {
        // Stop steps in order (hooks/stop-steps.mjs, the "stop" table): a block from an earlier step (verify) wins the turn.
        if (!(await pluginSkips("wrapup-stop", host))) {
          const cwd = String(input?.cwd || projectDir(input, host) || process.cwd());
          const answer = await quietly(async () => {
            const { ownVersion } = await import("../memory/own-version.mjs");
            return (await import("./stop-steps.mjs")).runStopSteps({ input, cwd, env: process.env, version: ownVersion(), host, fromProcessStart: processStart });
          });
          print(answer ?? {});
          return 0;
        }
        break;
      }
      case "session.end":
        // ad's own dispatcher runs its digest; the memory product's end-of-session work is session.mark.
        break;
      default:
        // tool.after, subagent.stop, session.mark, pre.compact (and skill.use, empty today): the event's row list.
        await T.runRows(T.rowsFor(event, { host, plugin, tool: String(input?.tool_name ?? "") }), ctx);
    }
    print({});
    return 0;
  }

  // The Stop's tree fingerprint, started before the rest of the hook loads so its git calls overlap that work (verify/stop.mjs
  // takes it through the per-Stop memo). Only when verify-stop's cheapest gates let it through; anything the Stop never took is
  // cancelled in the finally below.
  let startedTree = false;
  async function startStopTree(input) {
    try {
      const cwd = typeof input?.cwd === "string" && input.cwd ? input.cwd : null;
      if (!cwd) return;
      const [{ shouldFingerprint, DEADLINE_MS }, fp, { stopDeadline }] = await Promise.all([import("../verify/stop.mjs"), import("../verify/fingerprint.mjs"), import("./stop-steps.mjs")]);
      const t0 = Date.now();
      const deadline = Math.min(stopDeadline({ fromProcessStart: processStart }), t0 + DEADLINE_MS);
      // verify-stop's own gates (stopcheck off, read-only or plan-only, a folder too big, a reads-only session, no time). The cheap
      // input ones decide before any git; the file reads (settings, mode, state, transcript) run while `read-tree HEAD` does, and
      // `add -A` (the call that writes objects) waits for their yes. A Stop that would not fingerprint writes nothing to the repository.
      if (input?.stop_hook_active === true || input?.agent_id || input?.agent_type || !input?.session_id) return;
      startedTree = true;
      // (a microtask later: startTreeOf spawns read-tree first, then the gate's file reads run)
      const gate = Promise.resolve().then(() => shouldFingerprint(input, cwd, process.env, { deadline, sharedBinds: true, t0 })).then(Boolean, () => false);
      fp.startTreeOf(cwd, { env: process.env, deadline, gate });
    } catch {
      // verify-stop fingerprints the folder itself
    }
  }

  try {
    await main();
  } catch (err) {
    await log(`failed: ${err?.message ?? err}`);
    chunks.push("{}");
  } finally {
    if (slow) clearTimeout(slow);
    if (startedTree) {
      try {
        (await import("../verify/fingerprint.mjs")).cancelStartedTrees();
      } catch {
        // nothing started
      }
    }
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
