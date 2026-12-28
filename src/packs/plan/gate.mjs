// The plan gate (plugin-packs-2 plan, 4.1 "Gate (D4)"; part PL3). Three pieces, none of which warns by itself at Stop:
//   planGuard  a tool.before row: counts the distinct product-code paths this session writes (no git) and, at the first write that crosses a
//              threshold with no approved plan, adds ONE nudge line (the reason in it), once per session. A write outside an approved plan's
//              file list gets one drift nudge. In plan-only mode (or gate=block) the first product-code write with no approved plan is an
//              `ask`, once per session, and never a deny: where the host cannot ask in this permission mode it is a nudge instead.
//   planStop   a Stop row after verify-stop: in plan-only mode (or gate=block), with a threshold crossed and no approved plan, it blocks
//              once per session, never inside stop_hook_active. In every other mode it only records a line-threshold crossing (numstat)
//              for the next write-time nudge, and prints nothing.
//   the ignored-nudge counter: a session that was nudged and ends with no plan counts one; 3 in a row and `packs status` offers to
//              turn the gate off. A session with a plan resets it.
// Bound to the base: the record keeps the HEAD it was made on (read from .git, no git process; head-base.mjs). When HEAD moves to a different
// base (another branch, a rebase onto a new base, a reset) the record starts over (nudged, asked, blocked, counted, the paths): the new work
// gets its own nudge. Plain commits on top do not move the base. No git, a linked worktree or an unreadable HEAD: no binding, as before.
// plan.gate (sealed: loosening it is the user's own terminal's, packs/settings-write.mjs): auto (default) | block | warn (never asks or blocks)
// | off (none of the three). `plan snooze` (typed) silences the nudges for the session. Everything fails open: a corrupt record, no git,
// an error or a timeout leaves the call or the Stop alone.

import path from "node:path";
import { createHash } from "node:crypto";
import { readTextInside, writeTextInside } from "../store.mjs";
import { THRESHOLDS, isConfigPath, isExempt, packageOf } from "./score.mjs";

export const GATE_STATE_MAX = 16 * 1024;
export const MAX_PATHS = 200;
export const IGNORE_LIMIT = 3;
export const STOP_MIN_LEFT_MS = 800;

// The tools that can write a file: the edit tools, a patch, and the shells (a shell write counts only when it is an apply_patch).
const WRITE_TOOLS = /^(?:Write|Edit|MultiEdit|NotebookEdit|apply_patch|ApplyPatch|Bash|PowerShell|shell|shell_command|exec_command|local_shell|exec|container\.exec)$/i;
const sha = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 32);
const validSession = (s) => typeof s === "string" && s.length > 0 && s.length <= 128 && !/[\p{Cc}\p{Cf}]/u.test(s);

function readState(root, dir, name) {
  try {
    const r = readTextInside(root, ["state", "packs", dir], name, { maxBytes: GATE_STATE_MAX });
    if (!r.ok) return null;
    const v = JSON.parse(r.text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
function writeState(root, dir, name, value) {
  try {
    writeTextInside(root, ["state", "packs", dir], name, `${JSON.stringify(value)}\n`, { maxBytes: GATE_STATE_MAX });
    return true;
  } catch {
    return false;
  }
}

/** This session's gate record: { paths, nudged, drift, asked, blocked, lines, countedAs, base }. A missing or corrupt one reads as fresh. */
export function readGate(root, session) {
  const v = validSession(session) ? readState(root, "gate", `${sha(session)}.json`) : null;
  return {
    paths: Array.isArray(v?.paths) ? v.paths.filter((p) => typeof p === "string").slice(0, MAX_PATHS) : [],
    nudged: v?.nudged === true,
    drift: v?.drift === true,
    asked: v?.asked === true,
    blocked: v?.blocked === true,
    lines: Number.isFinite(v?.lines) ? v.lines : null,
    countedAs: v?.countedAs === "count" || v?.countedAs === "reset" ? v.countedAs : null,
    base: typeof v?.base === "string" && /^[0-9a-f]{40,64}(?: \S+)?$/.test(v.base) ? v.base : null,
  };
}
// (no base, no key: a record made without git stays byte for byte what it was)
export const writeGate = (root, session, { base, ...rest }) => validSession(session) && writeState(root, "gate", `${sha(session)}.json`, base ? { ...rest, base } : rest);

/** The ignored-nudge count of a project. */
export const ignoredCount = (root, project) => {
  const v = project ? readState(root, "gate-ignored", `${sha(project)}.json`) : null;
  return Number.isInteger(v?.n) && v.n > 0 ? v.n : 0;
};
/** `packs status`'s offer after IGNORE_LIMIT ignored nudges in a row, else "". */
export const ignoredOffer = (n) => (n >= IGNORE_LIMIT ? `plan: the plan nudge was ignored in the last ${n} sessions in this project. To stop it: packs config plan.gate=off (or plan.gate=warn).` : "");
const setIgnored = (root, project, n) => project && writeState(root, "gate-ignored", `${sha(project)}.json`, { n });

/**
 * Bind the record to HEAD's base (pure). cur = headBase() or null; onlyCommits(prevId) says whether HEAD got there by plain commits.
 * → { gate, reset }. No cur (no git, unreadable HEAD) or no stored base: nothing is reset. A changed ref or a changed commit that is not just
 * commits on top: a fresh record on the new base.
 */
export function bindBase(g, cur, onlyCommits = () => false) {
  if (!cur) return { gate: g, reset: false };
  if (g.base === null) return { gate: { ...g, base: cur.key }, reset: false };
  if (g.base === cur.key) return { gate: g, reset: false };
  const [prevId, prevRef = null] = g.base.split(" ");
  if (prevRef === cur.ref && onlyCommits(prevId)) return { gate: { ...g, base: cur.key }, reset: false };
  return { gate: { paths: [], nudged: false, drift: false, asked: false, blocked: false, lines: null, countedAs: null, base: cur.key }, reset: true };
}

/** A repo-relative, forward-slash path for a written file, or null when it is outside the project. */
export function relPath(p, cwd) {
  if (typeof p !== "string" || !p) return null;
  const abs = path.resolve(cwd || ".", p);
  const rel = path.relative(cwd || ".", abs);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

/** Does a plan's file list name this path (a plain path, or a glob: `*` within a folder, `**` across folders, `?` one character)? */
export function inPlan(rec, p) {
  for (const f of rec?.files ?? []) {
    if (f.path && f.path.replace(/^\.\//, "") === p) return true;
    if (f.glob) {
      const re = new RegExp(`^${f.glob.replace(/^\.\//, "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, ".*")}$`);
      if (re.test(p)) return true;
    }
  }
  return false;
}

/** The threshold the written paths cross (no git: files, packages, a config path; the lines a Stop recorded) → the reason, or "". */
export function crossing(paths, lines = null) {
  const counted = paths.filter((p) => !isExempt(p));
  if (counted.length >= THRESHOLDS.files) return `${counted.length} files so far`;
  const config = counted.find((p) => isConfigPath(p));
  if (config) return `a config or schema path (${config.slice(0, 60)})`;
  const pk = new Set(counted.map((p) => packageOf(p)).filter(Boolean));
  if (pk.size >= THRESHOLDS.packages) return `${pk.size} packages so far`;
  if (Number.isFinite(lines) && lines >= THRESHOLDS.lines) return `${lines} changed lines`;
  return "";
}

/** The gate's strength for this session: "off" | "warn" | "nudge" (auto, not plan-only) | "hard" (plan-only on auto, or block). */
export function gateLevel(setting, modes) {
  if (setting === "off") return "off";
  if (setting === "warn") return "warn";
  if (setting === "block") return "hard";
  return modes.includes("plan-only") ? "hard" : "nudge";
}

/**
 * The guard's decision for one write (pure: the caller reads and writes the state). → { gate, out: null | { kind: "nudge"|"drift"|"ask", line } }.
 *   g        readGate()           written  product-code paths of this call (repo-relative)
 *   level    gateLevel()          approved the session's approved plan record, or null
 *   snoozed  plan snooze typed
 */
export function decideWrite({ g, written, level, approved, snoozed, typedForm }) {
  const gate = { ...g, paths: [...g.paths] };
  for (const p of written) if (!gate.paths.includes(p) && gate.paths.length < MAX_PATHS) gate.paths.push(p);
  if (level === "off" || !written.length) return { gate, out: null };
  if (approved) {
    const off = written.find((p) => !inPlan(approved, p));
    if (off && !gate.drift && !snoozed) {
      gate.drift = true;
      return { gate, out: { kind: "drift", line: `plan: ${off.slice(0, 80)} is not in the approved plan's file list; amend the plan if the work moved (\`${typedForm} status\`).` } };
    }
    return { gate, out: null };
  }
  // (`asked` is set when the line is made, whether the host shows it as an ask or, where it cannot ask (a host without asks, a bypass mode), as a line:
  // either way it is shown once per session, and an ignored one counts in decideStop)
  if (level === "hard" && !gate.asked) {
    gate.asked = true;
    return { gate, out: { kind: "ask", line: `plan-only: this write changes product code and no plan is approved yet. Write the plan first (${typedForm} status), or allow this write.` } };
  }
  const why = crossing(gate.paths, gate.lines);
  if (why && !gate.nudged && !snoozed) {
    gate.nudged = true;
    return { gate, out: { kind: "nudge", line: `plan: ${why}; no reviewed plan: \`${typedForm}\`; snooze with \`${typedForm} snooze\`.` } };
  }
  return { gate, out: null };
}

/** The Stop's decision (pure). → { gate, block: null | reason, ignored: "count"|"reset"|null } */
export function decideStop({ g, level, approved, hasPlan, lines, stopHookActive }) {
  const gate = { ...g };
  if (Number.isFinite(lines)) gate.lines = lines;
  // The ignored-nudge counter: a session nudged or asked (plan-only's ask counts too) with no plan counts once; a later Stop of the same
  // session that finds a plan turns that into a reset (the session did act on the nudge). `countedAs` keeps each session to one move.
  let ignored = null;
  if (hasPlan && gate.countedAs !== "reset") {
    ignored = "reset";
    gate.countedAs = "reset";
  } else if (!hasPlan && gate.countedAs === null && (gate.nudged || gate.asked)) {
    ignored = "count";
    gate.countedAs = "count";
  }
  if (level !== "hard" || approved || stopHookActive || gate.blocked) return { gate, block: null, ignored };
  const why = crossing(gate.paths, gate.lines);
  if (!why) return { gate, block: null, ignored };
  gate.blocked = true;
  return { gate, block: why, ignored };
}

const typedFormOf = async (host) => {
  const { PRODUCT } = await import("../../product.mjs");
  // (the other host types the package form)
  return host === "claude" ? `/${PRODUCT.plugin}:plan` : `$${PRODUCT.package}-plan`;
};

/** What both rows need: the setting, the session's modes, the root, the project and the approved plan. null when the gate is off for this call. */
async function context({ session, cwd, env, root: given = null, project: givenProject = null }) {
  if (!validSession(session) || !cwd) return null;
  const { packSetting } = await import("../settings.mjs");
  if (packSetting("packs.enabled", { env }) === "off") return null;
  const setting = packSetting("plan.gate", { env });
  if (setting === "off") return null;
  // (`root`: the caller's, else this install's; the hook rows pass none)
  const root = given ?? (await import("../../ad-root.mjs")).adRoot({ env });
  const { readMode } = await import("../../work-mode-core.mjs");
  let modes = [];
  try {
    const m = readMode(session, { root });
    // a corrupt mode record: the gate does not guess plan-only (it fails open; the work mode's own guard fails safe)
    modes = m.corrupt ? [] : m.modes;
  } catch {
    modes = [];
  }
  const level = gateLevel(setting, modes);
  if (level === "off") return null;
  // read-only and lock-free: this runs on every write, so it must not load the registry writer (startup.test)
  const { readProjectKey } = await import("../project-key-read.mjs");
  const project = givenProject ?? readProjectKey(cwd, { env });
  let record = null;
  let approved = null;
  if (project) {
    const { currentPlan } = await import("./store.mjs");
    const { isApproved } = await import("./approval.mjs");
    record = currentPlan(root, project, session, { adopt: true })?.record ?? null;
    if (record && isApproved(record, { root, project })) approved = record;
  }
  return { root, project, level, record, approved };
}

/** The tool.before row. ctx = the dispatcher's ({ call: { input, host, out }, projectDir, log }). Fails open. */
export async function planGuard(ctx) {
  const call = ctx.call;
  if (!call || call.out) return;
  const input = call.input;
  try {
    // the cheap test first: a call that cannot write a file costs nothing more (no import, no read)
    if (!WRITE_TOOLS.test(String(input?.tool_name ?? ""))) return;
    const session = input?.session_id;
    const cwd = ctx.projectDir?.(input, call.host) || input?.cwd;
    const { writeTargets } = await import("../../rules/match.mjs");
    const targets = writeTargets({ tool: input?.tool_name, input: input?.tool_input ?? {} });
    if (!targets.length) return;
    const written = targets.map((p) => relPath(p, cwd)).filter((p) => p && !isExempt(p));
    if (!written.length) return;
    const c = await context({ session, cwd, env: ctx.env ?? process.env, root: ctx.root ?? null, project: ctx.project ?? null });
    if (!c) return;
    const { isSnoozed } = await import("./session.mjs");
    // The record follows the repo's base: a moved HEAD starts it over. Files only, no git process.
    const { headBase, commitsOnlySince } = await import("./head-base.mjs");
    const cur = await headBase(cwd, { env: ctx.env ?? process.env });
    const bound = bindBase(readGate(c.root, session), cur, (id) => commitsOnlySince(cur.gitDir, id));
    const r = decideWrite({ g: bound.gate, written, level: c.level, approved: c.approved, snoozed: isSnoozed(c.root, session), typedForm: await typedFormOf(call.host) });
    // An unwritable state would repeat the ask or nudge on every write: say nothing when the record can't be kept.
    if (!writeGate(c.root, session, r.gate) || !r.out) return;
    const { noticeOnly, toolDecision } = await import("../../hooks/host-capabilities.mjs");
    if (r.out.kind === "ask") {
      const d = toolDecision("ask", { host: call.host, permissionMode: input?.permission_mode, reason: r.out.line, notice: null });
      // never a hard deny: where the host cannot ask in this mode, the ask becomes a nudge line
      if (d?.hookSpecificOutput?.permissionDecision === "ask") call.out = d;
      else call.out = noticeOnly(call.host, r.out.line);
      return;
    }
    call.out = noticeOnly(call.host, r.out.line);
  } catch (err) {
    await ctx.log?.(`plan guard failed (the call ran): ${err?.message ?? err}`);
  }
}

/** The Stop row. ctx = runStopSteps' ({ input, cwd, env, deadline }). → { decision: "block", reason, systemMessage } once, or null. Fails open. */
export async function planStop(ctx) {
  try {
    const input = ctx.input ?? {};
    const session = input.session_id;
    const cwd = ctx.cwd || input.cwd;
    const env = ctx.env ?? process.env;
    const c = await context({ session, cwd, env, root: ctx.root ?? null, project: ctx.project ?? null });
    if (!c) return null;
    let lines = null;
    const g = readGate(c.root, session);
    const left = Number.isFinite(ctx.deadline) ? ctx.deadline - Date.now() : Infinity;
    // The line count matters only for a nudge still to come or a block still to make: skip the git spawn when neither can happen.
    const settled = c.approved !== null || (g.nudged && (c.level !== "hard" || g.blocked));
    if (!settled && left >= STOP_MIN_LEFT_MS) {
      try {
        const { numstat } = await import("../git-facts.mjs");
        const rows = numstat(cwd, { remainingMs: Math.min(600, left - 200), timeoutMs: 600, env });
        if (Array.isArray(rows)) lines = rows.filter((r) => !isExempt(String(r.path ?? ""))).reduce((n, r) => n + (Number(r.added) || 0) + (Number(r.deleted) || 0), 0);
      } catch {
        lines = null;
      }
    }
    const r = decideStop({ g, level: c.level, approved: c.approved, hasPlan: c.record !== null, lines, stopHookActive: input.stop_hook_active === true });
    // An unwritable state would block on every Stop: no block (and no count) when the record can't be kept.
    if (!writeGate(c.root, session, r.gate)) return null;
    if (r.ignored === "count") setIgnored(c.root, c.project, ignoredCount(c.root, c.project) + 1);
    if (r.ignored === "reset") setIgnored(c.root, c.project, 0);
    if (!r.block) return null;
    const { hostOf } = await import("../../hooks/host-capabilities.mjs");
    const form = await typedFormOf(hostOf(input));
    return {
      decision: "block",
      reason: `plan-only: this session changed product code (${r.block}) and no plan is approved. Write the plan with plan_write and ask the user to approve it (${form} status); do not continue the change until then. This stop is asked once.`,
      systemMessage: `plan: ${r.block} with no approved plan; asked the agent to write one (once).`,
    };
  } catch {
    return null;
  }
}
