// The trust guard (plan D5a, D6, D21): a PreToolUse step that asks before an edit
// loosens a test while a verify run is active for this session and folder.
//
//   guardApplies(input)        cheap: is this a call the guard looks at at all (no I/O)
//   verifyGuard(input, opts)   the step: null (nothing to say) or the hook's JSON
//
// Hot path (no run, wrong tool, opted out): node built-ins, the settings file and the
// run-state file only. trust.mjs and write-targets.mjs load only once a run is active
// and the call writes a file. It only ever ASKS (never denies), on every distinct weakening
// and on a retry of a denied edit (one ask per call); in nonstop, or on a host or mode where an ask can't be shown, it records
// the flag in the run's summary instead. Fails open: an error means no ask.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { STATE_FORMAT, getRunState, readableState, verifyDir, writePrivate } from "./state.mjs";
import { verifySetting } from "./settings.mjs";

export const GUARD_STEP = "verify-guard";
export const EDIT_TOOLS = /^(?:Write|Edit|MultiEdit|NotebookEdit)$/;
const PATCH_MARK = "*** Begin Patch";
const SHELL_TOOLS = /^(?:Bash)$/;

const patchText = (input) => {
  const c = input?.tool_input?.command ?? input?.tool_input?.patch ?? input?.tool_input?.input;
  const s = Array.isArray(c) ? c.map(String).join("\n") : typeof c === "string" ? c : "";
  return s.includes(PATCH_MARK) ? s : null;
};

/** Which kind of call this is to the guard: "edit", "patch", "shell" or null. No I/O. */
export function guardApplies(input, { shell = true } = {}) {
  const name = String(input?.tool_name ?? "");
  if (EDIT_TOOLS.test(name)) return patchText(input) ? "patch" : "edit";
  if (name === "apply_patch" || name === "ApplyPatch") return "patch";
  if (SHELL_TOOLS.test(name)) return patchText(input) ? "patch" : shell ? "shell" : null;
  return null;
}

// ---------------------------------------------------------------- paths

const winLike = (p) => /^[A-Za-z]:[\\/]/.test(p) || /^\\\\/.test(p) || (p.includes("\\") && !p.includes("/"));
/** Absolute path of `file` against `cwd`, in the flavour the path is written in. */
export function absOf(file, cwd) {
  const f = String(file);
  if (winLike(f) || (cwd && winLike(cwd))) return path.win32.resolve(cwd || "C:\\", f);
  return path.posix.resolve(cwd || "/", f);
}
/** The once-per-file key: forward slashes; case folded for Windows paths. */
export const fileKey = (abs) => (winLike(abs) ? abs.replace(/\\/g, "/").toLowerCase() : abs);

// ---------------------------------------------------------------- the change

function readOld(abs, maxBytes) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > maxBytes) return null;
    return fs.readFileSync(abs, "utf8");
  } catch {
    return null;
  }
}

const applyEdit = (text, oldS, newS, all) => {
  if (typeof oldS !== "string" || !oldS || !text.includes(oldS)) return null;
  return all ? text.split(oldS).join(newS ?? "") : text.replace(oldS, () => newS ?? "");
};

/** The edit tools' change as {file, old, new}: the whole file when it can be read, else the fragments. */
function editChanges(input, cwd, maxBytes) {
  const ti = input?.tool_input ?? {};
  const name = String(input.tool_name);
  const file = ti.file_path ?? ti.notebook_path ?? ti.path;
  if (typeof file !== "string" || !file) return [];
  const abs = absOf(file, cwd);
  const disk = readOld(abs, maxBytes);
  if (name === "Write") return [{ file: abs, old: disk ?? "", new: String(ti.content ?? "") }];
  if (name === "NotebookEdit") return [{ file: abs, old: "", new: String(ti.new_source ?? ""), fragment: true }];
  const edits = name === "MultiEdit" ? (Array.isArray(ti.edits) ? ti.edits : []) : [ti];
  if (disk != null) {
    let text = disk;
    for (const e of edits) {
      text = applyEdit(text, e?.old_string, e?.new_string, e?.replace_all === true);
      if (text == null) break;
    }
    if (text != null) return [{ file: abs, old: disk, new: text }];
  }
  return [{ file: abs, old: edits.map((e) => String(e?.old_string ?? "")).join("\n"), new: edits.map((e) => String(e?.new_string ?? "")).join("\n"), fragment: true }];
}

/** An apply_patch envelope: per file the old and new hunk text (context kept), or a deletion. */
export function parsePatch(text) {
  const out = [];
  let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\*\*\* (Add|Update|Delete) File: (.+?)\s*$/.exec(line);
    if (m) {
      cur = { op: m[1].toLowerCase(), file: m[2], old: [], new: [] };
      out.push(cur);
      continue;
    }
    if (/^\*\*\* (?:End Patch|Begin Patch)/.test(line)) {
      cur = null;
      continue;
    }
    const mv = /^\*\*\* Move to: (.+?)\s*$/.exec(line);
    if (mv && cur) {
      cur.moveTo = mv[1];
      continue;
    }
    if (!cur || cur.op === "delete" || line.startsWith("@@") || line.startsWith("*** ")) continue;
    if (line.startsWith("+")) cur.new.push(line.slice(1));
    else if (line.startsWith("-")) cur.old.push(line.slice(1));
    else if (line.startsWith(" ") || line === "") {
      cur.old.push(line.slice(1));
      cur.new.push(line.slice(1));
    }
  }
  return out.map((p) => ({ op: p.op, file: p.file, moveTo: p.moveTo, old: p.old.join("\n"), new: p.new.join("\n") }));
}

function patchChanges(text, cwd) {
  const out = [];
  for (const p of parsePatch(text)) {
    if (p.op === "delete") out.push({ file: absOf(p.file, cwd), deleted: true });
    else out.push({ file: absOf(p.moveTo ?? p.file, cwd), old: p.old, new: p.new, fragment: true });
    // A test file moved away: the source is gone unless it lands on a test path.
    if (p.moveTo) out.push({ file: absOf(p.file, cwd), deleted: true, movedTo: absOf(p.moveTo, cwd) });
  }
  return out;
}

// A word in a shell command that looks like a path (for unknown writers).
const pathWords = (command) => String(command).match(/[^\s'"`;|&<>()=]+\.[A-Za-z]{1,5}\b/g) ?? [];

async function shellChanges(command, cwd) {
  const { writeTargets } = await import("./write-targets.mjs");
  const wt = writeTargets(String(command ?? ""));
  const out = wt.targets.map((t) => ({ file: absOf(t, cwd), shell: true }));
  // Unknown writer (the plan: ask only while a run is active, which is the case here):
  // only the test paths the command names, so `npm test` alone never asks.
  if (wt.unknown) for (const w of pathWords(command)) out.push({ file: absOf(w, cwd), shell: true, unknown: true });
  return out;
}

// ---------------------------------------------------------------- the check

/** Hard-tier flags for one change, or [] (not a test file, no tampering). */
export async function flagsFor(change) {
  const T = await import("./trust.mjs");
  const lang = T.langOf(change.file);
  if (T.isSnapshotFile(change.file)) return change.shell || change.deleted || change.old !== change.new ? [{ kind: "snapshot-rewritten", detail: "a stored snapshot changes" }] : [];
  if (!lang || !T.isTestFile(change.file, change.new ?? "")) return [];
  if (change.movedTo && T.isTestFile(change.movedTo, change.new ?? "")) return [];
  if (change.deleted) return [{ kind: "test-file-deleted", detail: change.movedTo ? "the patch moves it to a non-test path" : "the patch deletes it" }];
  if (change.shell) return [{ kind: "shell-write", detail: change.unknown ? "a command the guard can't read names it" : "a shell command writes it; its new text can't be checked first" }];
  const big = (s) => Buffer.byteLength(s ?? "") > T.LIMITS.maxBytes;
  if (big(change.old) || big(change.new)) return [];
  return T.detect(change.old ?? "", change.new ?? "", lang).flags;
}

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const guardFile = (cwd, session, env) => path.join(verifyDir(cwd, { env }), "guard", `${sha(`${session}\0${path.resolve(cwd)}`).slice(0, 24)}.json`);

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

/**
 * Claim `key` for this session, under a lock. True when this call is the first for the key;
 * false when `isDup(previous entry)` (default: any earlier claim) says it was asked or recorded
 * before. A lock that can't be had
 * in time counts as first (an extra ask is safe; a missed one isn't).
 */
async function claimOnce(cwd, session, key, entry, env, isDup = () => true) {
  const file = guardFile(cwd, session, env);
  const { acquireLockWithin } = await import("../lock.mjs");
  let release = null;
  try {
    release = await acquireLockWithin(`verify-guard-${path.basename(file, ".json")}`, { dir: path.join(verifyDir(cwd, { env }), "locks"), waitMs: 1500, stepMs: 25 });
  } catch {
    release = null;
  }
  try {
    // A file of another format (a newer plugin's) is ignored: this session starts a fresh record.
    const st = readableState(readJson(file)) ?? { files: {} };
    if (st.files?.[key] && isDup(st.files[key])) return false;
    st.files = { ...(st.files && typeof st.files === "object" ? st.files : {}), [key]: entry };
    st.format = STATE_FORMAT;
    // Bounded: the 300 newest claims.
    const keys = Object.keys(st.files);
    if (keys.length > 300) for (const k of keys.sort((a, b) => (st.files[a]?.at ?? 0) - (st.files[b]?.at ?? 0)).slice(0, keys.length - 300)) delete st.files[k];
    writePrivate(file, JSON.stringify(st, null, 2) + "\n");
    return true;
  } finally {
    try {
      release?.();
    } catch {}
  }
}

/** Is nonstop this session's mode (the user's mode command)? Loaded only once a hit needs it. */
async function sessionIsNonstop(session, env) {
  try {
    const { adRoot } = await import("../ad-root.mjs");
    const wm = await import("../hooks/work-mode.mjs");
    const root = adRoot({ env });
    return wm.modeRecordState(String(session), { root }) === "ok" && wm.readMode(String(session), { root }).modes.includes("nonstop");
  } catch {
    return false;
  }
}

const SAME_CALL_MS = 3000;
const OFF_NOTICE = "\0guard-off-notice";
// A path as shown to the user and the model: JSON-quoted, no control characters, capped.
export const showPath = (p) => JSON.stringify(String(p).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "").slice(0, 160));

function recordInSummary(run, line) {
  const f = run?.sessionSummary;
  if (!f) return false;
  try {
    const cur = fs.readFileSync(f, "utf8");
    const head = "\n## Trust flags (recorded by the guard)\n";
    writePrivate(f, `${cur.includes(head) ? cur.replace(/\n?$/, "\n") : `${cur.replace(/\n?$/, "\n")}${head}`}- ${line}\n`);
    return true;
  } catch {
    return false;
  }
}

/**
 * The guard step. Returns null (say nothing) or the PreToolUse JSON.
 * @param {object} input  the hook payload
 * @param {{host?: string, cwd?: string, env?: object, shell?: boolean, now?: number, maxBytes?: number}} opts
 *   cwd: the project folder (the run state's key); shell: look at shell writes (setup route only);
 *   skip: async () => true when another entry runs this step (checked once a run is active)
 */
export async function verifyGuard(input, { host = "claude", cwd = null, env = process.env, shell = true, now = Date.now(), maxBytes = 1024 * 1024, skip = null } = {}) {
  const kind = guardApplies(input, { shell });
  if (!kind) return null;
  const off = verifySetting("guard", { env }) === "off";
  const session = input?.session_id;
  if (!session) return null;
  const dirs = [...new Set([cwd, input?.cwd].filter((d) => typeof d === "string" && d))];
  let run = null;
  let dir = null;
  for (const d of dirs) {
    run = getRunState(d, session, { env, now });
    if (run) {
      dir = d;
      break;
    }
  }
  if (!run) return null;
  // The plugin's copy stands aside when the setup entry runs the step (D21): decided
  // before anything is claimed, as both entries fire for the same call.
  if (skip && (await skip())) return null;
  // Off during a run: say so once per session (turning it off is the user's call, see settings.mjs).
  if (off) {
    const fresh = await claimOnce(dir, String(session), OFF_NOTICE, { at: now }, env);
    return fresh ? { systemMessage: "verify guard is off (verify.guard=off) during this verify run: test edits are not checked." } : null;
  }
  const base = input?.cwd || dir;
  const changes = kind === "edit" ? editChanges(input, base, maxBytes) : kind === "patch" ? patchChanges(patchText(input) ?? "", base) : await shellChanges(input?.tool_input?.command, base);
  const hits = [];
  for (const c of changes) {
    const flags = await flagsFor(c);
    if (flags.length) hits.push({ file: c.file, flags });
  }
  if (!hits.length) return null;
  // nonstop comes from the session's mode record (the user's mode command) only: neither a run's own --mode nor an environment variable loosens the guard.
  const nonstop = await sessionIsNonstop(session, env);
  const { HOSTS } = await import("../hooks/host-capabilities.mjs");
  const caps = HOSTS[host] ?? HOSTS.claude;
  const canAsk = !nonstop && caps.ask && caps.askModes.has(input?.permission_mode);
  // Asked on every distinct weakening and on every retry of a denied edit: the claim is per CALL, not per file.
  // The same call reaching the step twice (the setup entry and the plugin's copy both fire for it) is one ask:
  // the same tool_use_id, or with none, the same file and weakening within a few seconds.
  const callId = [input?.tool_use_id, input?.toolUseId, input?.call_id, input?.turn_id].find((v) => typeof v === "string" && v) ?? null;
  const fresh = [];
  for (const h of hits) {
    const kinds = h.flags.map((f) => f.kind);
    const digest = sha(JSON.stringify([fileKey(h.file), h.flags.map((f) => [f.kind, f.detail])])).slice(0, 24);
    const dup = (prev) => (callId ? prev.callId === callId : now - (prev.at ?? 0) < SAME_CALL_MS);
    if (await claimOnce(dir, String(session), `${fileKey(h.file)}\0${digest}`, { at: now, kinds, asked: canAsk, callId }, env, dup)) fresh.push(h);
  }
  if (!fresh.length) return null;
  const rel = (f) => {
    const r = winLike(f) ? path.win32.relative(base, f) : path.posix.relative(base, f);
    return r && !r.startsWith("..") ? r : f;
  };
  const describe = (h) => `${showPath(rel(h.file))}: ${h.flags.map((f) => `${f.kind} (${String(f.detail).slice(0, 80)})`).join(", ")}`;
  if (!canAsk) {
    for (const h of fresh) recordInSummary(run, describe(h));
    return caps.systemMessage ? { systemMessage: `verify guard: recorded in the verify summary (not asked${nonstop ? ": nonstop" : " here"}): ${fresh.map(describe).join("; ")}` } : null;
  }
  const reason = `verify guard: this edit may weaken a test while a verify run is active — ${fresh.map(describe).join("; ")}. Asked on every such edit; turning the guard off is yours (verify config guard=off, your own terminal).`;
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason }, systemMessage: reason };
}
