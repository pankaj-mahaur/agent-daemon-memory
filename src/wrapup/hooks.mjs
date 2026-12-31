// The wrap-up loop's hook steps (13 §2): what the dispatcher runs at prompt.submit, session.end,
// pre.compact and session.start. Cheap by construction: a prompt step reads and writes one small
// state file. Nothing here calls a model, the network, or any apply code, and nothing here blocks a
// turn, asks for a wrap-up or reminds of one: a pass starts only when the user types the command.
//
// Every step never throws: a failure answers "nothing" and the session goes on.

import path from "node:path";
import { effectiveMode, ensureConfig } from "./config.mjs";
import { optsOut, wrapCommand } from "./phrases.mjs";
import { readSession, updateSession, writePending } from "./state.mjs";
import { transcriptHasEdits } from "./transcript.mjs";
import { headSha } from "./git.mjs";
import { sweep } from "./store.mjs";
import { currentBase } from "./targets.mjs";
import { sub, writeJson } from "./util.mjs";

const guard = async (fn) => {
  try {
    return await fn();
  } catch {
    return null;
  }
};

/** Facts about how this process was started: a headless run, an ad worker, a flow run, a subagent's call. */
export function sessionKind(env = process.env, input = {}) {
  return {
    headless: env.CLAUDE_CODE_ENTRYPOINT === "sdk-cli" || env.CLAUDE_CODE_SESSION_ATTENDED === "0" || Boolean(env.AD_HEADLESS),
    // Not CLAUDE_CODE_CHILD_SESSION: Claude Code sets it in every hook, a session the user sits in front of included. A subagent is told by its agent_id.
    worker: env.AD_WORKER === "1",
    flowRun: Boolean(env.AD_FLOW_RUN),
    subagent: Boolean(input?.agent_id || input?.agent_type),
  };
}

// prompt.submit -----------------------------------------------------------------------------

/**
 * Called for a prompt the user typed (the dispatcher passes the prompt-source verdict).
 * Records the session's counters.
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
      // The same ear as the notes learned from prompts (memory/capture-prompt.mjs).
      const { classifyPrompt } = await import("../mistakes/classify.mjs");
      corrected = classifyPrompt(prompt).correction;
    }
    const out = optsOut(prompt);
    const flow = /^\s*\/(?:agent-daemon-flows:|flow:)/i.test(prompt);
    updateSession(cwd, sid, (s) => {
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
      }
      return s;
    });
    return cmd?.skip ? { systemMessage: "wrap-up: skipped for this session." } : null;
  });
}

// session.end -------------------------------------------------------------------------------

/**
 * SessionEnd: a session that did something and got no pass leaves one marker (13 §2.1). Pure
 * file work, well inside the 1 s budget. The marker holds the session id, the transcript path
 * and the head before and after: `/wrap-up --last` works from it when the user types that.
 */
export function endStep({ input, cwd, env = process.env, now = Date.now() }) {
  return guard(() => {
    if (effectiveMode({ env }) === "off") return null;
    const sid = input?.session_id;
    const s = sid ? readSession(cwd, sid) : null;
    if (!s) return null;
    const kind = sessionKind(env, input);
    if (kind.headless || kind.worker || kind.flowRun || kind.subagent || s.flow || s.optout) return null;
    if (s.status && s.status !== "offered") return null; // (offered: a state file of an older version)
    const headEnd = headSha(cwd);
    const edits = transcriptHasEdits(s.transcript) === true || Boolean(s.head && headEnd && headEnd !== s.head);
    if (!edits && !(s.corrections > 0)) return null; // nothing happened worth a pass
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

/** The drafts' housekeeping: expired and outdated ones go. Says nothing. */
export const startStep = ({ cwd, env = process.env, now = Date.now() }) =>
  guard(() => {
    if (effectiveMode({ env }) !== "off") sweep(cwd, { now, current: (p) => currentBase(cwd, p, env) });
    return null;
  });
