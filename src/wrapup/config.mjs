// The wrap-up loop's settings (13 §8): `config wrapup <off|offer|auto>`, per-kind opt-outs,
// AD_WRAPUP=off. A small JSON file in ad's own memory folder, which agent shells and the
// agent's write tools are kept out of (hooks/self-protect.mjs protects <root>/memory).
//
// The default is `auto` (owner decision, 9 Dec 2026): a pass runs by itself once per
// non-trivial session and only stores PENDING proposals; nothing is applied until the user
// accepts it in their own terminal. Narrowing (off, offer, a kind switched off) needs
// nothing. Widening (auto from a narrower mode, a kind switched back on) needs the review
// token, the same rule as `config review`. A damaged file reads as `offer`: it never
// widens.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { KIND_NAMES } from "./kinds.mjs";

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
    if (e?.code === "ENOENT") return { mode: DEFAULT_MODE, off: [], exclude: [], damaged: false };
    return { mode: "offer", off: [], exclude: [], damaged: true };
  }
  try {
    const j = JSON.parse(raw);
    const mode = MODES.includes(j?.mode) ? j.mode : null;
    if (!mode) throw new Error("mode");
    const off = Array.isArray(j.off) ? j.off.filter((k) => KIND_NAMES.includes(k)) : [];
    const exclude = Array.isArray(j.exclude) ? j.exclude.filter((x) => typeof x === "string" && x && x.length <= 200).slice(0, 50) : [];
    return { mode, off, exclude, damaged: false };
  } catch {
    return { mode: "offer", off: [], exclude: [], damaged: true };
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
  fs.writeFileSync(tmp, JSON.stringify({ mode: cfg.mode, off: cfg.off, exclude: cfg.exclude ?? [] }), { mode: 0o600 });
  fs.renameSync(tmp, file);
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

export const kindEnabled = (kind, cfg = readConfig()) => !cfg.off.includes(kind);
export const excluded = (target, cfg = readConfig()) => cfg.exclude.some((p) => String(target).replace(/\\/g, "/").startsWith(p));
