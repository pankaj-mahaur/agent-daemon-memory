// The two MCP tools of the loop, and the CLI verbs that mirror them (13 §3, §5.2):
//   wrapup_brief   builds the capped, scrubbed brief of the session (data for the host's model)
//   wrapup_submit  validates the model's answer and stores PENDING proposals
// Neither can apply anything: this module imports no apply code and no review service, and
// the tools are annotated as writing plugin data only. Applying is the user's own review
// command (apply.mjs, behind the review token).

import { readJournal } from "../hooks/journal.mjs";
import { effectiveMode } from "./config.mjs";
import { buildBrief, saveBrief } from "./brief.mjs";
import { clearPending, currentSession, listPending, updateSession } from "./state.mjs";
import { pendingCount } from "./store.mjs";
import { submit } from "./submit.mjs";
import { MAX_PENDING } from "./util.mjs";

/** The brief for the current session (or, with `last`, the newest session that ended without a pass). → text for the model. */
export async function briefTool({ cwd, scope = "full", last = false, env = process.env, lastAssistant = "", now = Date.now() }) {
  const mode = effectiveMode({ env });
  const cur = currentSession(cwd);
  let session = null;
  if (last) {
    const m = listPending(cwd, { except: cur?.session ?? null })[0];
    if (!m) return "wrapup_brief: no earlier session is waiting for a wrap-up.";
    session = { session: m.session, transcript: m.transcript, head: m.head_start, started: null, typed: m.typed, corrections: m.corrections };
  } else {
    if (!cur) return "wrapup_brief: no session has been recorded for this project yet, so there is nothing to wrap up.";
    if (mode === "off" && cur.status !== "typed") return "wrapup_brief: wrap-up is switched off.";
    if (cur.status === "done") return "wrapup_brief: wrap-up already ran for this session.";
    if (cur.status === "skipped") return "wrapup_brief: wrap-up was skipped for this session.";
    session = cur;
  }
  if (pendingCount(cwd) >= MAX_PENDING) return `wrapup_brief: ${MAX_PENDING} proposals already wait for the user's review; nothing more is drafted until some are decided.`;
  if (!last && !["typed", "blocked"].includes(cur.status ?? "")) updateSession(cwd, cur.session, (s) => ({ ...s, status: "typed", typed_at: now }));
  const journal = await readJournal({ cwd }).catch(() => null);
  const brief = buildBrief({ cwd, session, scope: scope === "lessons" ? "lessons" : "full", journal, lastAssistant, env, now });
  saveBrief(cwd, brief, session);
  return brief.text;
}

/** Store the model's proposals. → one line for the model. */
export async function submitTool({ cwd, args, host = "unknown", env = process.env, now = Date.now() }) {
  const r = await submit({ cwd, answer: { brief_id: args?.brief_id, proposals: args?.proposals }, briefId: args?.brief_id ?? null, host, env, now });
  // A session that ended without a wrap-up and was wrapped up now has no marker to offer any more.
  if (r.ok && r.session) clearPending(cwd, r.session);
  return r.line;
}

/** The tool entry the MCP server calls. `scope`: the server's bound project scope. */
export async function callWrapupTool(name, args, { scope, host }) {
  const cwd = scope?.dir;
  if (!cwd) return "This memory server isn't bound to a project folder, so there is no session to wrap up.";
  if (name === "wrapup_brief") return briefTool({ cwd, scope: args?.scope, last: args?.last === true });
  if (name === "wrapup_submit") return submitTool({ cwd, args, host });
  throw new Error(`unknown tool: ${name}`);
}
