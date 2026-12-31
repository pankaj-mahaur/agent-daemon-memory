// The wrap-up loop's settings (13 §8): `config wrapup <off|offer|auto>`, per-kind opt-outs,
// AD_WRAPUP=off. A small JSON file in ad's own memory folder (<root>/memory).
//
// auto (the default): the user's command, and one line at the start of a new Claude Code session
// that an earlier one is waiting (waiting.mjs); the agent may then make the pass by itself.
// offer: only the user's command. off: nothing. Whatever starts a pass, it saves unreviewed notes
// and PENDING drafts; no draft is applied until the user does it in their own terminal. Narrowing (off, offer, a kind switched off) needs
// nothing. Widening (auto from a narrower mode, a kind switched back on) needs the review
// token, the same rule as `config review`. A damaged file reads as `offer`: it never
// widens.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { KIND_NAMES } from "./kinds.mjs";
import { realOrResolved } from "./util.mjs";

export const MODES = Object.freeze(["off", "offer", "auto"]);
const RANK = { off: 0, offer: 1, auto: 2 };
export const DEFAULT_MODE = "auto";

export const configPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "memory", "wrapup.json");

// The review service is loaded only by the verbs that change a setting: a hook reads the file and nothing else.
const tokenOk = async (token) => (await import("../memory/review-service.mjs")).isReviewToken(token);

/** → { mode, off: string[] kinds switched off, exclude: string[] path prefixes, damaged } */
export function readConfig({ env = process.env } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(configPath({ env }), "utf8");
  } catch (e) {
    // Never installed: the default. But a file that was there and is gone (the loop has run here before, or the
    // marker below exists) reads as offer: deleting the settings never widens what the loop may do.
    if (e?.code === "ENOENT") return everRan({ env }) ? { mode: "offer", off: [], exclude: [], backlog: {}, damaged: true } : { mode: DEFAULT_MODE, off: [], exclude: [], backlog: {}, damaged: false };
    return { mode: "offer", off: [], exclude: [], backlog: {}, damaged: true };
  }
  try {
    const j = JSON.parse(raw);
    const mode = MODES.includes(j?.mode) ? j.mode : null;
    if (!mode) throw new Error("mode");
    const off = Array.isArray(j.off) ? j.off.filter((k) => KIND_NAMES.includes(k)) : [];
    const exclude = Array.isArray(j.exclude) ? j.exclude.filter((x) => typeof x === "string" && x && x.length <= 200).slice(0, 50) : [];
    // Opt-in backlog files, one per project (keyed by the project's real path): a path the user chose with `config wrapup backlog`.
    const backlog = {};
    if (j.backlog && typeof j.backlog === "object" && !Array.isArray(j.backlog)) for (const [k, v] of Object.entries(j.backlog)) if (typeof v === "string" && v && v.length <= 200 && typeof k === "string" && k.length <= 500) backlog[k] = v;
    return { mode, off, exclude, backlog, damaged: false };
  } catch {
    return { mode: "offer", off: [], exclude: [], backlog: {}, damaged: true };
  }
}

const seenFile = ({ env = process.env } = {}) => path.join(adRoot({ env }), "memory", "wrapup.seen");
const dataRoot = ({ env = process.env } = {}) => path.join(adRoot({ env }), "memory", "wrapup");
// (Not wrapup.key: `setup` and the packs' settings make that key too, before any session, and the default was then never in force.)
const everRan = ({ env = process.env } = {}) => {
  try {
    return fs.existsSync(dataRoot({ env })) || fs.existsSync(seenFile({ env }));
  } catch {
    return false;
  }
};

/**
 * First use writes the settings file (the default, auto), so a later deletion is noticed. Called by the
 * prompt step before it writes any state; does nothing when the file is there or the loop ran before.
 */
export function ensureConfig({ env = process.env } = {}) {
  try {
    const file = configPath({ env });
    if (fs.existsSync(file) || everRan({ env })) return;
    write({ mode: DEFAULT_MODE, off: [], exclude: [], backlog: {} }, { env });
  } catch {
    // best effort
  }
}

/** The mode in force: AD_WRAPUP=off (CI, scripts) beats the file. */
export function effectiveMode({ env = process.env } = {}) {
  if (String(env.AD_WRAPUP ?? "").toLowerCase() === "off") return "off";
  return readConfig({ env }).mode;
}

function write(cfg, { env = process.env } = {}) {
  const file = configPath({ env });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ mode: cfg.mode, off: cfg.off, exclude: cfg.exclude ?? [], backlog: cfg.backlog ?? {} }), { mode: 0o600 });
  fs.renameSync(tmp, file);
  // A marker that the settings existed: a file deleted later is noticed (it reads as offer, never as the default).
  try {
    fs.writeFileSync(seenFile({ env }), "1", { mode: 0o600 });
  } catch {
    // best effort
  }
}

/**
 * Set the mode. Widening needs the review token (the user's own terminal); narrowing doesn't.
 * @returns {{ok:true, mode:string, changed:boolean}|{ok:false, why:string}}
 */
export async function setMode(mode, { token = null, env = process.env } = {}) {
  if (!MODES.includes(mode)) return { ok: false, why: `mode must be one of ${MODES.join(", ")}` };
  const cur = readConfig({ env });
  const widening = RANK[mode] > RANK[cur.mode] || (cur.damaged && RANK[mode] > RANK.offer);
  if (widening && !(await tokenOk(token))) return { ok: false, why: "turning wrap-up up needs your own terminal" };
  if (mode === cur.mode && !cur.damaged) return { ok: true, mode, changed: false };
  write({ ...cur, mode }, { env });
  return { ok: true, mode, changed: true };
}

/** Switch kinds off (`-skill`) or back on (`+skill`). A kind name matches itself and its family prefix. */
export async function setKinds(changes, { token = null, env = process.env } = {}) {
  const cur = readConfig({ env });
  const off = new Set(cur.off);
  let widening = false;
  for (const c of changes) {
    const sign = c[0];
    const name = c.slice(1);
    const hit = KIND_NAMES.filter((k) => k === name || k.startsWith(`${name}-`));
    if (!["+", "-"].includes(sign) || !hit.length) return { ok: false, why: `unknown kind change: ${c} (use -<kind> or +<kind>; kinds: ${KIND_NAMES.join(", ")})` };
    for (const k of hit) {
      if (sign === "-") off.add(k);
      else if (off.delete(k)) widening = true;
    }
  }
  if (widening && !(await tokenOk(token))) return { ok: false, why: "switching a kind back on needs your own terminal" };
  write({ ...cur, off: [...off] }, { env });
  return { ok: true, off: [...off] };
}

/** Add (`add`) or remove (`remove`) a project-relative path prefix proposals must stay out of. Removing widens. */
export async function setExclude({ add = null, remove = null }, { token = null, env = process.env } = {}) {
  const cur = readConfig({ env });
  const set = new Set(cur.exclude);
  if (add) {
    const p = String(add).replace(/\\/g, "/").replace(/^\.?\//, "");
    if (!p || p.startsWith("..") || p.startsWith("/")) return { ok: false, why: "give a path inside the project, like docs/internal/" };
    set.add(p);
  }
  if (remove) {
    const p = String(remove).replace(/\\/g, "/").replace(/^\.?\//, "");
    if (set.delete(p) && !(await tokenOk(token))) return { ok: false, why: "removing an exclude needs your own terminal" };
  }
  write({ ...cur, exclude: [...set] }, { env });
  return { ok: true, exclude: [...set] };
}

/** The key of a project in the backlog map: its real path. */
export const projectKey = (cwd) => realOrResolved(cwd);

/** The backlog file chosen for this project (project-relative), or null: no choice, no backlog-item. */
export const backlogFor = (cwd, cfg = readConfig()) => cfg.backlog?.[projectKey(cwd)] ?? null;

/**
 * Choose (`path`) or clear (`path` null) this project's backlog file. Choosing opens a file to writes, so it needs the
 * review token (the user's own terminal); clearing needs nothing. The path is judged as apply will judge it.
 */
export async function setBacklog(cwd, rel, { token = null, env = process.env } = {}) {
  const cur = readConfig({ env });
  const backlog = { ...cur.backlog };
  if (rel === null) {
    delete backlog[projectKey(cwd)];
    write({ ...cur, backlog }, { env });
    return { ok: true, backlog: null };
  }
  const { resolveBacklog } = await import("./places.mjs");
  const r = resolveBacklog(cwd, rel);
  if (!r.ok) return { ok: false, why: `that can't be the backlog: ${r.why}` };
  if (backlog[projectKey(cwd)] !== r.rel && !(await tokenOk(token))) return { ok: false, why: "choosing a backlog file needs your own terminal" };
  backlog[projectKey(cwd)] = r.rel;
  write({ ...cur, backlog }, { env });
  return { ok: true, backlog: r.rel };
}

export const kindEnabled = (kind, cfg = readConfig()) => !cfg.off.includes(kind);
// Compared after normalising both sides (separators, a leading ./, case): a target spelled `Docs\Internal\x.md` is the excluded path.
const segments = (s) => String(s).replace(/\\/g, "/").split("/").filter((x) => x !== "." && x !== "").map((x) => x.toLowerCase());
// Whole segments: `docs/internal` excludes docs/internal/x.md and not docs/internal-notes/x.md.
export const excluded = (target, cfg = readConfig()) => {
  const t = segments(target);
  return cfg.exclude.some((p) => {
    const e = segments(p);
    return e.length > 0 && e.every((seg, i) => t[i] === seg);
  });
};
