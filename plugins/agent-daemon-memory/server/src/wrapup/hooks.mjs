// The wrap-up loop's hook steps (13 §2): what the dispatcher runs at prompt.submit,
// stop, session.end, pre.compact and session.start. Cheap by construction: a prompt step
// reads and writes one small state file, a Stop step reads one and returns when the session
// is no end. Nothing here calls a model, the network, or any apply code; the only thing a hook
// can do to start a pass is ask the host for one Stop block, once per session.
//
// Every step never throws: a failure answers "nothing" and the session goes on.

import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { fileOf } from "../work-mode-core.mjs";
import { effectiveMode, ensureConfig } from "./config.mjs";
import { wrapupReason } from "../hooks/generated-prompts.mjs";
import { otherBlockPending } from "../hooks/stop-state.mjs";
import { endPhrase, optsOut, wrapCommand } from "./phrases.mjs";
import { listPending, readSession, updateSession, writePending, autoPassesToday, lastThreeIgnored } from "./state.mjs";
import { decide, COST_LINE } from "./gate.mjs";
import { transcriptHasEdits } from "./transcript.mjs";
import { headSha } from "./git.mjs";
import { listProposals, pendingCount, sweep } from "./store.mjs";
import { currentBase } from "./targets.mjs";
import { DAY_MS, readJson, sessionKey, sub, writeJson } from "./util.mjs";
import { KINDS } from "./kinds.mjs";
import { PRODUCT, pinnedCommand } from "../product.mjs";

/**
 * The words of the Stop block's reason. Short, no command (a model-visible reason never names
 * one), and registered as a generated prompt (hooks/generated-prompts.mjs) so it is never
 * captured as something the user said.
 */
export { wrapupReason as stopReason } from "../hooks/generated-prompts.mjs";

const guard = async (fn) => {
  try {
    return await fn();
  } catch {
    return null;
  }
};

/** Facts about how this process was started: a headless run, an ad worker, a flow run, a child session. */
export function sessionKind(env = process.env, input = {}) {
  return {
    headless: env.CLAUDE_CODE_ENTRYPOINT === "sdk-cli" || env.CLAUDE_CODE_SESSION_ATTENDED === "0" || Boolean(env.AD_HEADLESS),
    worker: env.AD_WORKER === "1" || Boolean(env.CLAUDE_CODE_CHILD_SESSION),
    flowRun: Boolean(env.AD_FLOW_RUN),
    subagent: Boolean(input?.agent_id || input?.agent_type),
  };
}

/** The session's work modes, read where work-mode-core keeps them; none when unreadable. */
export function readWorkModes(session, { root = adRoot() } = {}) {
  if (!session) return [];
  const r = readJson(fileOf(session, root));
  return Array.isArray(r?.modes) ? r.modes.filter((m) => typeof m === "string").slice(0, 8) : [];
}

// prompt.submit -----------------------------------------------------------------------------

/**
 * Called for a prompt the user typed (the dispatcher passes the prompt-source verdict).
 * Records the session's counters and the end signal; an end phrase costs no model call.
 */
export async function promptStep({ input, source, cwd, env = process.env, now = Date.now() }) {
  return guard(async () => {
    if (effectiveMode({ env }) === "off") return null;
    const sid = input?.session_id;
    const prompt = String(input?.prompt ?? "");
    if (!sid || !source?.typed || !prompt) return null;
    const kind = sessionKind(env, input);
    if (kind.subagent || kind.worker) return null;
    ensureConfig({ env });
    const cmd = wrapCommand(prompt);
    let corrected = false;
    if (!cmd) {
      const { extractFromText } = await import("../hooks/extractors.mjs");
      corrected = extractFromText(prompt, { speaker: "user", maxLearnings: 4 }).some((l) => (l.type === "correction" || l.type === "gotcha") && l.confidence >= 0.55);
    }
    const end = cmd ? null : endPhrase(prompt);
    const out = optsOut(prompt);
    const flow = /^\s*\/(?:agent-daemon-flows:|flow:)/i.test(prompt);
    // The tree the session starts on, once (verify's Stop check judges changes against it, not against the commit).
    let tree0;
    if (readSession(cwd, sid)?.tree0 === undefined) {
      try {
        tree0 = await (await import("../verify/baseline.mjs")).sessionBaseTree(cwd, { env });
      } catch {
        tree0 = null;
      }
    }
    updateSession(cwd, sid, (s) => {
      if (s.tree0 === undefined) s.tree0 = tree0 ?? null;
      s.cwd = cwd;
      s.host = input?.host ?? s.host ?? null;
      if (typeof input?.transcript_path === "string") s.transcript = input.transcript_path;
      s.started ??= now;
      s.head ??= headSha(cwd);
      s.prompts = (s.prompts ?? 0) + 1;
      if (!cmd) s.typed = (s.typed ?? 0) + 1;
      if (corrected) s.corrections = (s.corrections ?? 0) + 1;
      if (flow) s.flow = true;
      if (out) s.optout = true;
      if (cmd?.skip) {
        s.status = "skipped";
        s.reason = "skipped by the user";
      } else if (cmd) {
        s.status = "typed";
        s.typed_at = now;
        s.last = cmd.last || undefined;
      } else if (end) {
        s.end_signal = end;
        s.end_at = now;
      } else if (s.end_signal) {
        // the user went on working after an end phrase: it was no end
        delete s.end_signal;
      }
      return s;
    });
    return cmd?.skip ? { systemMessage: "wrap-up: skipped for this session." } : null;
  });
}

// stop --------------------------------------------------------------------------------------

const noticeLine = (cwd, sid, version) => {
  const ps = listProposals(cwd, { status: "pending", session: sid });
  if (!ps.length) return null;
  const by = {};
  for (const p of ps) by[KINDS[p.kind]?.label ?? p.kind] = (by[KINDS[p.kind]?.label ?? p.kind] ?? 0) + 1;
  const parts = Object.entries(by).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, n]) => `${n} ${k}`).join(", ");
  return `wrap-up: ${ps.length} proposal${ps.length === 1 ? "" : "s"} saved (${parts}). Nothing is applied until you review it in your own terminal: ${reviewCmd(version)}`;
};

const reviewCmd = (version) => (version ? pinnedCommand("review", version) : `npx -y ${PRODUCT.package} review`);
const wrapCmd = `/${PRODUCT.plugin}:wrap-up`;

/**
 * The Stop step → { decision:"block", reason, systemMessage? } | { systemMessage } | {}.
 * At most one block per session. `stop_hook_active` means a Stop hook already continued the
 * model this turn (verify's, or this step's own block: then the pass has run): wrap-up never
 * blocks inside it, and a block verify sent in the same turn always wins (hooks/stop-steps.mjs).
 */
export async function stopStep({ input, cwd, env = process.env, version = null, now = Date.now() }) {
  const none = {};
  return (
    (await guard(async () => {
      const sid = input?.session_id;
      if (!sid) return none;
      const s = readSession(cwd, sid);
      if (!s) return none;
      const mode = effectiveMode({ env });
      if (mode === "off") return none;
      // After our own block, or after the typed command: the pass has run. Tell the user once.
      if ((s.status === "blocked" || s.status === "typed") && !s.noticed) {
        const line = noticeLine(cwd, sid, version);
        updateSession(cwd, sid, (x) => ({ ...x, status: x.status === "blocked" ? "done" : x.status, noticed: true }));
        return line ? { systemMessage: line } : none;
      }
      if (!s.end_signal || s.status) return none;
      if (input?.stop_hook_active) return none; // inside someone's block: wait for the next Stop
      // Another Stop step (verification, possibly in another process) has a block pending in this session: wait, and spend nothing.
      if (otherBlockPending(sid, "wrapup-stop", now)) return none;
      const facts = {
        edits: transcriptHasEdits(s.transcript) === true || Boolean(s.head && headSha(cwd) && headSha(cwd) !== s.head),
        corrections: s.corrections ?? 0,
      };
      const d = decide({
        trigger: "stop",
        mode,
        state: s,
        facts,
        session: sessionKind(env, input),
        workModes: readWorkModes(sid),
        queue: { pending: pendingCount(cwd), autoToday: autoPassesToday(cwd, now), ignored: lastThreeIgnored(cwd) },
      });
      if (d.action === "run") {
        updateSession(cwd, sid, (x) => ({ ...x, status: "blocked", blocked_at: now, reason: d.reason }));
        return { decision: "block", reason: wrapupReason(sessionKey(sid)), systemMessage: `wrap-up: saving what this session learned (${COST_LINE}); you review it later, nothing is applied.` };
      }
      if (d.action === "offer") {
        updateSession(cwd, sid, (x) => ({ ...x, status: "offered", reason: d.reason }));
        return { systemMessage: `wrap-up: this session changed things worth saving. Type ${wrapCmd} to save what it learned (${COST_LINE}).` };
      }
      // skip: a reason that can change (trivial, a cap) leaves the session open for a later end phrase; the rest closes it.
      const transient = ["trivial", "daily-cap", "queue-full", "unattended-mode"].includes(d.reason);
      updateSession(cwd, sid, (x) => {
        if (transient) {
          delete x.end_signal;
          return x;
        }
        return { ...x, status: "skipped", reason: d.reason };
      });
      return none;
    })) ?? none
  );
}

// session.end -------------------------------------------------------------------------------

/**
 * SessionEnd: a session that did something and got no pass leaves one marker (13 §2.1). Pure
 * file work, well inside the 1 s budget. The marker holds the session id, the transcript path
 * and the head before and after; the next session start offers `/wrap-up --last`.
 */
export function endStep({ input, cwd, env = process.env, now = Date.now() }) {
  return guard(() => {
    if (effectiveMode({ env }) === "off") return null;
    const sid = input?.session_id;
    const s = sid ? readSession(cwd, sid) : null;
    if (!s) return null;
    const kind = sessionKind(env, input);
    if (kind.headless || kind.worker || kind.flowRun || kind.subagent || s.flow || s.optout) return null;
    if (s.status && s.status !== "offered") return null;
    const headEnd = headSha(cwd);
    const edits = transcriptHasEdits(s.transcript) === true || Boolean(s.head && headEnd && headEnd !== s.head);
    const d = decide({ trigger: "marker", mode: effectiveMode({ env }), state: s, facts: { edits, corrections: s.corrections ?? 0 }, session: kind, queue: { pending: pendingCount(cwd) } });
    if (d.action !== "offer") return null;
    writePending(cwd, sid, { transcript: s.transcript ?? null, cwd, head_start: s.head ?? null, head_end: headEnd, prompts: s.prompts ?? 0, typed: s.typed ?? 0, corrections: s.corrections ?? 0, edits, ended_at: now, reason: String(input?.reason ?? "").slice(0, 40) });
    return { marked: true };
  });
}

// pre.compact -------------------------------------------------------------------------------

/** PreCompact: a snapshot of the counters and the files touched (compaction drops detail from the context). Never blocks. */
export async function compactStep({ input, cwd, env = process.env, now = Date.now() }) {
  return guard(async () => {
    if (effectiveMode({ env }) === "off") return null;
    const sid = input?.session_id;
    const s = sid ? readSession(cwd, sid) : null;
    if (!s || !s.transcript) return null;
    const { readTranscript } = await import("./transcript.mjs");
    const t = readTranscript(s.transcript, { maxBytes: 8 * 1024 * 1024 });
    writeJson(path.join(sub(cwd, "snapshots"), `${String(sid).replace(/[^A-Za-z0-9._-]/g, "_")}.json`), { session: sid, at: now, typed: s.typed ?? 0, corrections: s.corrections ?? 0, head: s.head ?? null, edits: t.edits.slice(0, 80), failures: t.failures.length });
    return { snapshot: true };
  });
}

// session.start -------------------------------------------------------------------------------

const remindFile = (cwd) => path.join(sub(cwd, "ledger"), "reminder.json");

/** Called by a review in the user's terminal: the reminder cadence starts over. */
export const resetReminder = (cwd) => writeJson(remindFile(cwd), { last: 0, n: 0 });

/**
 * The line(s) for the start of an attended session: the queue's ready count (daily, then
 * weekly after three reminders nobody acted on) and, once, the offer for a session that ended
 * without a wrap-up. Also runs the queue's expiry and outdated sweep. → a string or null.
 */
export function startLines({ input, cwd, env = process.env, version = null, now = Date.now() }) {
  return guard(() => {
    if (effectiveMode({ env }) === "off") return null;
    sweep(cwd, { now, current: (p) => currentBase(cwd, p, env) });
    const lines = [];
    const n = pendingCount(cwd);
    if (n > 0) {
      const r = readJson(remindFile(cwd)) ?? { last: 0, n: 0 };
      const gap = r.n >= 3 ? 7 * DAY_MS : DAY_MS;
      if (now - (r.last ?? 0) >= gap) {
        const by = {};
        for (const p of listProposals(cwd, { status: "pending" })) by[KINDS[p.kind]?.label ?? p.kind] = (by[KINDS[p.kind]?.label ?? p.kind] ?? 0) + 1;
        lines.push(`wrap-up: ${n} proposal${n === 1 ? "" : "s"} ready (${Object.entries(by).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, c]) => `${c} ${k}`).join(", ")}). Review in your own terminal: ${reviewCmd(version)}`);
        writeJson(remindFile(cwd), { last: now, n: (r.n ?? 0) + 1 });
      }
    }
    const marker = listPending(cwd, { except: input?.session_id ?? null }).find((m) => !m.offered_at && now - (m.ended_at ?? 0) < 7 * DAY_MS);
    if (marker) {
      writePending(cwd, marker.session, { ...marker, offered_at: now });
      lines.push(`wrap-up: your last session ended without a wrap-up. Type ${wrapCmd} --last to save what it learned (${COST_LINE}).`);
    }
    return lines.length ? lines.join("\n") : null;
  });
}

