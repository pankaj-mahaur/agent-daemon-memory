// The two MCP tools of the loop, and the CLI verbs that mirror them (13 §3, §5.2):
//   wrapup_brief   builds the capped, scrubbed brief of the session (data for the host's model)
//   wrapup_submit  validates the model's answer: clean learnings go to this project's memory as
//                  unreviewed notes (submit.mjs), everything else is stored as a PENDING draft
// Neither can apply a draft or accept a note: this module imports no apply code and no review
// service, and the tools are annotated as writing plugin data only. Applying is the user's own
// review command (apply.mjs, behind the review token).

import { readJournal } from "../hooks/journal.mjs";
import { effectiveMode } from "./config.mjs";
import { buildBrief, saveBrief } from "./brief.mjs";
import { clearPending, listSessions, listWaiting, readPending, readSession, updateSession } from "./state.mjs";
import { notesForBrief, notesOfSession } from "./notes.mjs";
import { submit } from "./submit.mjs";

/** A session is active while it was touched in the last 20 minutes, has not had its pass and has not ended. */
const ACTIVE_MS = 20 * 60_000;

/** The brief for the current session (or, with `last`, the newest session that ended without a pass). → text for the model. */
export async function briefTool({ cwd, scope = "full", last = false, session: hostSession = null, env = process.env, lastAssistant = "", now = Date.now() }) {
  const mode = effectiveMode({ env });
  const own = hostSession ? String(hostSession).slice(0, 96) : null;
  let session = null;
  if (last) {
    // The newest session that ended without a pass. The caller's own id only says which one it is not.
    if (mode === "off") return "wrapup_brief: wrap-up is switched off.";
    const m = listWaiting(cwd, { except: own })[0];
    if (!m) return "wrapup_brief: no earlier session is waiting for a wrap-up.";
    session = { session: m.session, transcript: m.transcript, head: m.head_start, started: readSession(cwd, m.session)?.started ?? null, ended: m.ended_at, typed: m.typed, corrections: m.corrections };
  } else {
    const cur = own ? readSession(cwd, own) : onlyActive();
    if (typeof cur === "string") return cur;
    if (!cur) return own ? "wrapup_brief: that session isn't recorded for this project." : "wrapup_brief: no session has been recorded for this project yet, so there is nothing to wrap up.";
    if (mode === "off" && cur.status !== "typed") return "wrapup_brief: wrap-up is switched off.";
    if (cur.status === "done") return "wrapup_brief: wrap-up already ran for this session.";
    if (cur.status === "skipped") return "wrapup_brief: wrap-up was skipped for this session.";
    session = cur;
    if (!["typed", "blocked"].includes(cur.status ?? "")) updateSession(cwd, cur.session, (s) => ({ ...s, status: "typed", typed_at: now }));
  }
  const journal = await readJournal({ cwd }).catch(() => null);
  const captured = await notesOfSession(cwd, session.session).catch(() => []);
  const notes = scope === "lessons" ? null : await notesForBrief(cwd).catch(() => null);
  // The packs' brief blocks (the evolve pack's local evidence): data like the rest of the brief; one that fails adds nothing.
  const blocks = scope === "lessons" ? [] : await import("../packs/brief-blocks.mjs").then((m) => m.collectBriefBlocks({ cwd, session: session.session, env, now })).catch(() => []);
  const brief = buildBrief({ cwd, session, scope: scope === "lessons" ? "lessons" : "full", captured, journal, notes, lastAssistant, blocks, env, now });
  saveBrief(cwd, brief, session);
  // One open brief per session: a submit answers it once (a malformed answer leaves it open to retry).
  updateSession(cwd, session.session, (s) => ({ ...s, brief_open: brief.id }), { touch: !last });
  // The handoff pack's facts-only draft (packs-2 H2): a brief is a natural moment for it. Fail-open and never part of the brief. Not for an
  // earlier session: the facts of now are not where that one stopped, and its own Stop step wrote its draft.
  if (!last) await import("../packs/handoff/draft.mjs").then((m) => m.writeDraft({ cwd, session: session.session, host: null, source: "brief", env, now, deadline: Date.now() + 3000 })).catch(() => {});
  return brief.text;

  // Without a name the newest session is used only when it is the only active one: two sessions open here are never guessed between.
  function onlyActive() {
    const all = listSessions(cwd);
    const ended = new Set(listWaiting(cwd).map((m) => m.session));
    const active = all.filter((s) => now - (s.updated ?? 0) < ACTIVE_MS && !["done", "skipped"].includes(s.status ?? "") && !ended.has(s.session));
    if (active.length > 1) return "wrapup_brief: more than one session is active in this project, so it can't tell which to wrap up. Run the wrap-up command from the session you mean.";
    return active[0] ?? all[0] ?? null;
  }
}

/** Store the model's proposals. → one line for the model. */
export async function submitTool({ cwd, args, host = "unknown", env = process.env, now = Date.now() }) {
  const r = await submit({ cwd, answer: { brief_id: args?.brief_id, proposals: args?.proposals }, briefId: args?.brief_id ?? null, host, env, now });
  // A session that ended without a wrap-up and was wrapped up now waits no more, and its next end leaves no marker again.
  if (r.ok && r.session && readPending(cwd, r.session)) {
    clearPending(cwd, r.session);
    updateSession(cwd, r.session, (s) => ({ ...s, status: s.status ?? "done" }), { touch: false });
  }
  return r.line;
}

/** The tool entry the MCP server calls. `scope`: the server's bound project scope. */
export async function callWrapupTool(name, args, { scope, host }) {
  const cwd = scope?.dir;
  if (!cwd) return "This memory server isn't bound to a project folder, so there is no session to wrap up.";
  if (name === "wrapup_brief") return briefTool({ cwd, scope: args?.scope, last: args?.last === true, session: typeof args?.session === "string" && args.session ? args.session : null });
  if (name === "wrapup_submit") return submitTool({ cwd, args, host });
  throw new Error(`unknown tool: ${name}`);
}
