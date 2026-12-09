// tool.before's rows (packs-2 P0.1a): the dispatcher's old toolBeforeMain (ad's and the launcher's entry) and pluginGuardMain (the
// plugin's own PreToolUse entry), moved here unchanged and cut along the line that was already there: the rules check (self-protection
// and the rules) and the trust guard. One table (step-table.mjs "tool.before") serves both entries; a row's `plugin` field says which.
//
// ad's entry (L7 D5, D10; fail-open since 28 Nov 2026): the whole payload. When the check itself breaks — an unreadable payload, rules
// that can't be read or trusted while guards.active exists, an internal error — the call runs: the failure goes to the hook log (doctor
// counts it) and, while rules are active, the user gets a notice that the call ran unchecked. Only a check that ran and matched (a rule,
// self-protection) asks or stops.
//
// The plugin's entry (the edit tools and the shell): self-protection, the work mode's read-only ask, then the trust guard. The rules
// check stays the setup entry's, and so does self-protection when that entry is installed: both pass through when setup's
// `rules-check` entry runs (D21), so nothing runs twice. A plugin-only install has no other entry, so without this its shell and
// file tools would reach no check at all. Fails open, like the setup entry (a failure goes to the hook log).

import { rowsFor } from "../step-table.mjs";

const io = () => import("../io.mjs");

// The verify engine's run command (plugin copy, launcher verb, npx), as typed in a shell.
const VERIFY_RUN = /\bverify(?:\.mjs)?["']?\s+run\b/;

/** ad's / the launcher's entry. `ctx.call` carries the call's state from row to row. */
export async function runToolBefore(ctx) {
  const { text, over, hostFlag, log, print } = ctx;
  const { input, raw, why } = (await io()).parseWhole(text, { over });
  const { hostOf } = await import("../host-capabilities.mjs");
  const host = input ? hostOf(input, { flag: hostFlag }) : hostOf(/"turn_id"\s*:/.test(raw) ? { turn_id: "?" } : {}, { flag: hostFlag });
  const tb = await import("../tool-before.mjs");
  const call = (ctx.call = { input, why, host, tb, out: null, warning: null, checkFail: null, spOff: false });
  await runRows(ctx, host, false);
  // A row that failed was logged and ended the chain; what it had decided so far stands, and the answer is that or {}.
  if (call.failed) {
    print(call.out ?? {});
    return 0;
  }
  // The user switched self-protection off (`protect off`): the check made no decision for this call.
  if (call.spOff) await log("self-protect: off");
  if (call.checkFail) await log(`couldn't check a call (it ran unchecked): ${call.checkFail}`);
  if (call.warning) await log(call.warning);
  if (call.out) print(call.out);
  return 0;
}

/**
 * The rows of one entry, in order. A row that throws is logged (with the words each entry's own catch used before the tables) and ends
 * the chain, but never takes `call.out` with it: a deny an earlier row made is still the answer. A row not marked selfSkip is left
 * to ad's own entry on the plugin's copy when that entry runs its step (the core rows all ask for themselves).
 */
async function runRows(ctx, host, plugin) {
  const call = ctx.call;
  for (const row of rowsFor("tool.before", { host, plugin, tool: String(call.input?.tool_name ?? "") })) {
    try {
      if (plugin && !row.selfSkip && (await ctx.pluginSkips(row.name, host))) continue;
      await row.run(ctx);
    } catch (err) {
      call.failed = true;
      await ctx.log(plugin ? `${row.name.replaceAll("-", " ")} failed (the call ran unasked): ${err?.message ?? err}` : `tool.before failed (it ran unchecked): ${err?.message ?? err}`);
      return;
    }
  }
}

/** The plugin's PreToolUse entry. */
export async function runPluginGuard(ctx) {
  const { text, over, hostFlag, log, print } = ctx;
  try {
    const { input } = (await io()).parseWhole(text, { over });
    if (!input) return print({}), 0;
    const { hostOf } = await import("../host-capabilities.mjs");
    const host = hostOf(input, { flag: hostFlag });
    ctx.call = { input, host, out: null };
    await runRows(ctx, host, true);
    print(ctx.call.out ?? {});
  } catch (err) {
    await log(`verify guard failed (the call ran unasked): ${err?.message ?? err}`);
    print({});
  }
  return 0;
}

/** The rules check: ad's entry runs self-protection, the rules, the work mode and the tmux record; the plugin's runs self-protection only. */
export async function rulesCheck(ctx) {
  return ctx.plugin ? pluginSelfProtect(ctx) : adRulesCheck(ctx);
}

async function pluginSelfProtect(ctx) {
  const { log, pluginSkips } = ctx;
  const call = ctx.call;
  const { input, host } = call;
  try {
    const tb = await import("../tool-before.mjs");
    if (tb.selfProtectTriggered(input) && !(await pluginSkips("rules-check", host))) {
      let spOff = false;
      const sp = (await import("../self-protect.mjs")).selfProtect(input, { host, onOff: () => (spOff = true) });
      if (spOff) await log("self-protect: off");
      if (sp) call.out = tb.selfProtectDecision(sp, input, host);
    }
  } catch (err) {
    await log(`self-protection failed in the plugin's entry (the call ran unchecked): ${err?.message ?? err}`);
  }
}

async function adRulesCheck(ctx) {
  const { log } = ctx;
  const call = ctx.call;
  const { input, why, host, tb } = call;
  const failed = async (reason, payload) => {
    const { loadGuards, readActive } = await import("../guards.mjs");
    const g = loadGuards();
    const active = readActive();
    // Only a current snapshot the sentinel vouches for decides "no active rules" (fewer rules
    // or another store defers to the sentinel, as toolBefore's backstop does).
    return tb.failOpen(payload, { host, snapshot: tb.failSnapshot(g, active), rulesExist: Boolean(active), why: reason });
  };
  if (!input) {
    await log(`couldn't read a call (it ran unchecked): ${why}`);
    call.out = await failed("couldn't read this call");
    return;
  }
  let selfProtect = null;
  try {
    // Self-protection first, loaded only when the text needs it (D12 fast path).
    selfProtect = tb.selfProtectTriggered(input) ? (await import("../self-protect.mjs")).selfProtect(input, { host, onOff: () => (call.spOff = true) }) : null;
    call.out = tb.toolBefore(input, { host, onWarning: (w) => (call.warning = w), onCheckFail: (w) => (call.checkFail = w), selfProtect });
    // Work mode read-only (hooks/work-mode.mjs): an ask before a write, only when nothing
    // else decided. It never relaxes a rule's or self-protection's decision.
    if (!call.out) {
      try {
        const WM = await import("../work-mode.mjs");
        const why = WM.readOnlyReason(input, tb.callText(input), { host });
        if (why) {
          const { toolDecision } = await import("../host-capabilities.mjs");
          call.out = toolDecision("ask", { host, permissionMode: input?.permission_mode, reason: why, notice: null });
        }
      } catch (err) {
        await log(`couldn't read the work mode: ${err?.message ?? err}`);
      }
    }
    // A `tmux new -s <name>` that runs without an ask: recorded before it runs, so keys sent
    // to that session later aren't asked about (D12b). Not recorded → they ask.
    if (!call.out && /\btmux\b/.test(tb.callText(input))) {
      try {
        (await import("../self-protect.mjs")).recordTmuxSessions(input, { host });
      } catch (err) {
        await log(`couldn't record a tmux session: ${err?.message ?? err}`);
      }
    }
  } catch (err) {
    await log(`couldn't check a call against the rules (it ran unchecked): ${err?.message ?? err}`);
    call.out = await failed("couldn't check this call against your rules", input);
    // Self-protection ran and decided before the rules failed: its decision stands.
    if (selfProtect) call.out = tb.selfProtectDecision(selfProtect, input, host);
  }
}

/**
 * Work mode read-only, the plugin entry's copy (packs-2 P0.1b): the same ask, words and write test as ad's rules check (adRulesCheck),
 * only when nothing decided before it (self-protection wins), and not when ad's own `rules-check` entry runs it. Fails open.
 */
export async function workModeAsk(ctx) {
  const { log, pluginSkips } = ctx;
  const call = ctx.call;
  const { input, host } = call;
  if (call.out) return;
  try {
    const WM = await import("../work-mode.mjs");
    const why = WM.readOnlyReason(input, (await import("../tool-before.mjs")).callText(input), { host });
    if (why && !(await pluginSkips("rules-check", host))) {
      const { toolDecision } = await import("../host-capabilities.mjs");
      call.out = toolDecision("ask", { host, permissionMode: input?.permission_mode, reason: why, notice: null });
    }
  } catch (err) {
    await log(`couldn't read the work mode: ${err?.message ?? err}`);
  }
}

/** The trust guard (verify): asks only, fails open. */
export async function verifyGuard(ctx) {
  return ctx.plugin ? pluginVerifyGuard(ctx) : adVerifyGuard(ctx);
}

async function pluginVerifyGuard(ctx) {
  const { pluginSkips, projectDir } = ctx;
  const call = ctx.call;
  const { input, host } = call;
  const G = await import("../../verify/guard.mjs");
  if (!call.out && G.guardApplies(input)) call.out = await G.verifyGuard(input, { host, cwd: projectDir(input, host), shell: false, skip: () => pluginSkips(G.GUARD_STEP, host) });
}

async function adVerifyGuard(ctx) {
  const { log, projectDir } = ctx;
  const call = ctx.call;
  const { input, host, tb } = call;
  // A `verify run` starting in the agent's shell: bind this session to it, so the run state
  // carries the session the guard looks up (hosts whose command text can't name it).
  if (input && /^(?:Bash|PowerShell|shell|exec_command)$/.test(String(input.tool_name ?? "")) && VERIFY_RUN.test(tb.callText(input)) && input.session_id && !call.out?.hookSpecificOutput?.permissionDecision) {
    try {
      (await import("../../verify/state.mjs")).bindSession(projectDir(input, host) || input.cwd, input.session_id);
    } catch (err) {
      await log(`couldn't bind the verify run to this session: ${err?.message ?? err}`);
    }
  }
  // The trust guard (verify), when no rule or self-protection decided: asks only, fails open.
  if (input && !call.out?.hookSpecificOutput?.permissionDecision) {
    try {
      const G = await import("../../verify/guard.mjs");
      if (G.guardApplies(input)) {
        const g = await G.verifyGuard(input, { host, cwd: projectDir(input, host) });
        if (g) call.out = { ...(call.out ?? {}), ...g, ...(call.out?.systemMessage && g.systemMessage ? { systemMessage: `${call.out.systemMessage}\n${g.systemMessage}` } : {}) };
      }
    } catch (err) {
      await log(`verify guard failed (the call ran unasked): ${err?.message ?? err}`);
    }
  }
}
