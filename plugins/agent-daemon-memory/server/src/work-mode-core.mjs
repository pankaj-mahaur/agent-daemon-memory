// Work modes, the part that holds no host wiring (hooks/work-mode.mjs is the rest): the mode
// names and meanings, the combining and stricter-wins rules, and the read of a session's
// record. Pure data and reads, no prompt hooks, so the flows server can carry it (it
// imports nothing outside this folder, ad-root.mjs and node:).
//
// A session's record lives in <ad root>/state/work-modes/<session hash>.json (one small file
// per session) with a source: "user" (the user's command or their own tool call) or "detected"
// (a phrase noticed in their typed prompt). Presets act only on "user".

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "./ad-root.mjs";

/** name → one-line meaning (shown to the user and injected into the agent's context). */
export const MODES = Object.freeze({
  auto: "picks the fitting way of working per task and keeps going between parts without waiting for 'continue'",
  "plan-only": "plan first: write and review the plan, no product code until the user approves it",
  "read-only": "read and report only: no file edits, no git writes, no restarts",
  guided: "give one numbered step at a time for the user to run, wait for their output, then the next",
  "part-by-part": "one part at a time (build, test, review), report N of M, move on without waiting",
  "step-through": "one part at a time, wait for the user's 'next' after each part",
  nonstop: "keep going to the end, take own picks on matters of taste and note them",
  loop: "repeat the work under a stated stop condition and budget until it is met",
  parallel: "after the plan, split independent parts across subagents and verify each result",
  "commit-each": "the user asked for a commit at each milestone in this task: name each commit, stage files by name, never push",
  ship: "the user asked to push (and deploy only if they said deploy or live) in this task: name each push or deploy before it runs",
});

export const MODE_NAMES = Object.freeze(Object.keys(MODES));
export const WRITERS = new Set(["part-by-part", "step-through", "nonstop", "loop", "parallel", "commit-each", "ship"]);

/** Every mode, every time: no mode is permission to commit, push, deploy, delete or spend. */
export const HARD_RULE = "No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.";

/** Order a list, apply the combining rules → { modes, note } (note: what was dropped and why). */
export function combine(list) {
  let modes = [...new Set(list.filter((m) => MODE_NAMES.includes(m) && m !== "auto"))];
  const notes = [];
  if (modes.includes("read-only") && modes.some((m) => WRITERS.has(m))) {
    notes.push(`read-only can't combine with ${modes.filter((m) => WRITERS.has(m)).join(", ")}: read-only kept`);
    modes = modes.filter((m) => !WRITERS.has(m));
  }
  if (modes.includes("nonstop") && (modes.includes("guided") || modes.includes("read-only"))) {
    notes.push("guided and read-only override nonstop");
    modes = modes.filter((m) => m !== "nonstop");
  }
  if (modes.includes("step-through") && modes.includes("part-by-part")) modes = modes.filter((m) => m !== "part-by-part");
  modes.sort((a, b) => MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b));
  return { modes, note: notes.join("; ") || null };
}

/* ------------------------------------------------------------------ */
/* Stricter wins (presets: a preset's default against the session's)  */
/* ------------------------------------------------------------------ */

/**
 * How much a mode holds the agent back, 0 (none) to 6. Gates (read-only, guided, plan-only)
 * stop the work at a point; paces (nonstop < loop, parallel, part-by-part < step-through)
 * say how it moves between parts; commit-each and ship are add-ons that never hold anything
 * back. The order is the one the presets print.
 */
export const STRICTNESS = Object.freeze({ auto: 0, ship: 0, "commit-each": 0, nonstop: 1, loop: 2, parallel: 2, "part-by-part": 2, "step-through": 3, "plan-only": 4, guided: 5, "read-only": 6 });
export const PACES = new Set(["nonstop", "loop", "parallel", "part-by-part", "step-through"]);

/**
 * The strictest reading of a list of modes: combine()'s rules, then among the paces only the
 * strictest rank stays (step-through beats part-by-part, loop and parallel; those beat
 * nonstop). Gates and add-ons coexist with a pace: plan-only + loop, part-by-part + commit-each.
 * → { modes, dropped: [{ mode, why }] }
 */
export function strictest(list) {
  const asked = [...new Set((list ?? []).filter((m) => MODE_NAMES.includes(m) && m !== "auto"))];
  const first = combine(asked);
  const dropped = asked.filter((m) => !first.modes.includes(m)).map((mode) => ({ mode, why: first.modes.includes("read-only") ? "read-only is stricter" : "a stricter mode is set" }));
  let modes = first.modes;
  const top = Math.max(0, ...modes.filter((m) => PACES.has(m)).map((m) => STRICTNESS[m]));
  for (const m of modes.filter((x) => PACES.has(x) && STRICTNESS[x] < top)) dropped.push({ mode: m, why: "a stricter pace is set" });
  modes = modes.filter((m) => !PACES.has(m) || STRICTNESS[m] === top);
  return { modes, dropped };
}

/** What two modes mean together, when it is more than the sum of the parts. Keys: sorted, joined with "+". */
export const COMBINED = Object.freeze({
  "loop+plan-only": "revise the plan, review by review, until no critical or high finding is left, then stop for the user's approval",
  "commit-each+part-by-part": "the big-build rhythm: build, test and review one part, then name one commit for it (stage files by name, never push), then the next part",
});

/** The combined meaning of a list of modes, or null. */
export function combinedMeaning(modes) {
  const list = [...(modes ?? [])].sort();
  const hits = Object.keys(COMBINED).filter((k) => k.split("+").every((m) => list.includes(m)));
  return hits.length ? hits.map((k) => `${k.split("+").sort((a, b) => MODE_NAMES.indexOf(a) - MODE_NAMES.indexOf(b)).join(" + ")}: ${COMBINED[k]}`).join("; ") : null;
}

/* ------------------------------------------------------------------ */
/* State reads: <adRoot>/state/work-modes/<session hash>.json          */
/* ------------------------------------------------------------------ */

export const dirOf = (root) => path.join(root, "state", "work-modes");
export const key = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 32);
export const fileOf = (session, root) => path.join(dirOf(root), `${key(session)}.json`);
export const projectKey = (dir) => {
  let r = path.resolve(String(dir));
  try {
    r = fs.realpathSync.native(r); // macOS: /var is /private/var in a server's cwd
  } catch {
    // gone: as spelled
  }
  return process.platform === "win32" || process.platform === "darwin" ? r.toLowerCase() : r;
};
export const CURRENT = (root) => path.join(dirOf(root), "current.json");
export const KEEP_MS = 14 * 86_400_000;

export const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
/**
 * Where a session's mode came from: "user" (their command), "tool" (the memory_mode tool,
 * which the agent calls), "detected" (a phrase noticed in their typed prompt).
 */
export const SOURCES = Object.freeze(["user", "tool", "detected"]);

/**
 * The modes that can only hold the agent back: the gates and the paces except nonstop. A mode
 * a tool call or an override names counts only if it is one of these; commit-each, ship and
 * nonstop are the user's own words and are never taken from anything else.
 */
export const TIGHTENING = Object.freeze(["plan-only", "read-only", "guided", "part-by-part", "step-through"]);
export const isTightening = (m) => TIGHTENING.includes(m);

/** A record that exists but can't be trusted: not a list of modes, or a mode name this version doesn't know. */
const unreadable = (r) => !r || !Array.isArray(r.modes) || r.modes.some((m) => !MODE_NAMES.includes(m));

/**
 * This session's mode record → { modes, source: "user"|"tool"|"detected"|null, at, corrupt }.
 * One rule for an unknown mode name, here, in modeRecordState and in readSessionMode: the record
 * is corrupt (the known names are still returned, so the user sees them; callers that enforce a
 * mode fail safe on corrupt, and a preset doesn't read it).
 */
export function readMode(session, { root = adRoot() } = {}) {
  const empty = { modes: [], source: null, at: null, corrupt: false, toolModes: [] };
  if (!session) return empty;
  const f = fileOf(session, root);
  if (!fs.existsSync(f)) return empty;
  const r = readJson(f);
  if (!r || !Array.isArray(r.modes)) return { ...empty, corrupt: true };
  const modes = combine(r.modes).modes;
  // The modes an agent's tool call added on top of the user's own: the record stays the user's (the tool can't relax it), these are named.
  const toolModes = Array.isArray(r.toolModes) ? modes.filter((m) => r.toolModes.includes(m)) : [];
  return { modes, source: SOURCES.includes(r.source) ? r.source : null, at: r.at ?? null, corrupt: unreadable(r), toolModes };
}

/**
 * A session's mode, as the memory_mode tool reads it → { session, modes, source:
 * "user"|"tool"|"detected"|"none", readable, scope: "session"|"folder" }. Presets call this
 * (flows context) and act only on source "user" (and take "tool" as tighten-only).
 * `session`: the real session id when the caller has it, read exactly (a session with no
 * record is auto). Without it, the newest session the prompt hook saw in this folder: with
 * two sessions open in one folder that can be the other one (scope "folder"). No session
 * recorded, or a record that is corrupt (not JSON, or holding a mode name this version doesn't know, the one
 * rule readMode and modeRecordState use), is readable: false with no modes (a preset then runs
 * on its own default).
 */
export function readSessionMode(cwd, { root = adRoot(), session = null } = {}) {
  const exact = typeof session === "string" && session !== "";
  const id = exact ? session : currentSession(cwd, { root });
  const scope = exact ? "session" : "folder";
  if (!id) return { session: null, modes: [], source: "none", readable: false, scope };
  const r = readMode(id, { root });
  if (r.corrupt) return { session: id, modes: [], source: "none", readable: false, scope };
  return { session: id, modes: r.modes, source: r.modes.length ? r.source ?? "none" : "none", readable: true, scope };
}

/** Whether this session's mode record is missing, readable, or present but corrupt (callers fail safe on corrupt). */
export function modeRecordState(session, { root = adRoot() } = {}) {
  if (!session) return "missing";
  const f = fileOf(session, root);
  if (!fs.existsSync(f)) return "missing";
  return unreadable(readJson(f)) ? "corrupt" : "ok";
}

export function currentSession(dir, { root = adRoot() } = {}) {
  if (!dir) return null;
  return (readJson(CURRENT(root)) ?? {})[projectKey(dir)]?.session ?? null;
}

export const label = (modes) => (modes.length ? modes.join(" + ") : "auto");
export const meaning = (modes) => {
  if (!modes.length) return `auto: ${MODES.auto}`;
  const both = combinedMeaning(modes);
  return modes.map((m) => `${m}: ${MODES[m]}`).join("; ") + (both ? `; together, ${both}` : "");
};

