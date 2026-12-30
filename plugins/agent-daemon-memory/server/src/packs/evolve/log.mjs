// The skill usage log (packs-2 plan 4.4, decision D3). Append-only JSONL, written by a hook, read by `packs skills stats` and the
// `skills_insights` tool:
//
//   <ad root>/memory/skill-usage/<projectKey>/<yyyy-mm>.jsonl     one line a record, at most 200 bytes, at most 2 MB a month
//
// What a line holds: hashes, skill names, counters and codes. NEVER prompt text, unless evolve.log=snippets (the user opted in with the
// user's own terminal): then `x` carries the first words of the prompt, secrets redacted, still inside the 200 bytes. With evolve.log=off (or
// packs.enabled=off) nothing is written, here or in the hook's state files. Nothing is written inside the repository: the root is the
// ad root. Node built-ins and the packs' own link-safe folder walk only (no SQLite, no git): a hook loads this.
//
//   { k: "fire"|"miss"|"corr", t: <unix seconds>, skill, ver?, session: <12 hex>, turn?: <8 hex>, n: <turn ordinal>, src?: "tool"|"slash"|"read",
//     score?: <0..1, miss only>, h?: <12 hex: sha256 of the prompt>, x?: <snippet> }

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { walkInside } from "../store.mjs";
import { packSetting } from "../settings.mjs";

export const LOG_STORE = "skill-usage";
export const LINE_MAX = 200;
export const MONTH_MAX = 2 * 1024 * 1024;
export const KINDS = Object.freeze(["fire", "miss", "corr"]);
export const SOURCES = Object.freeze(["tool", "slash", "read"]);
/** A snippet is at most this many characters (and the whole line still fits LINE_MAX). */
export const SNIPPET_MAX = 60;
const MONTH_RE = /^\d{4}-\d{2}\.jsonl$/;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

export const sha12 = (s) => createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 12);
export const sha8 = (s) => createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 8);

/** "on" | "snippets" | "off": the log's mode. packs.enabled=off means off. A read that fails reads as the tightest ("off"). */
export function logMode({ env = process.env } = {}) {
  try {
    if (packSetting("packs.enabled", { env }) === "off") return "off";
    const v = packSetting("evolve.log", { env });
    return v === "snippets" ? "snippets" : v === "off" ? "off" : "on";
  } catch {
    return "off";
  }
}

/** The bare name of a skill: `plugin:skill` and `skill` are one skill (the host names a plugin skill both ways). */
export const bareName = (name) => (String(name).includes(":") ? String(name).slice(String(name).lastIndexOf(":") + 1) : String(name));

/** A skill name safe to store: [A-Za-z0-9._:-], at most 64 characters; null for anything else. */
export const safeSkillName = (name) => (typeof name === "string" && NAME_RE.test(name.trim()) ? name.trim() : null);

export const monthName = (ms) => `${new Date(ms).toISOString().slice(0, 7)}.jsonl`;

/** The record as one line, or null when it cannot be made to fit LINE_MAX. Fields are fixed and typed here; nothing else gets in. */
export function buildLine(rec, { snippets = false } = {}) {
  const skill = safeSkillName(rec?.skill);
  if (!skill || !KINDS.includes(rec.k)) return null;
  const o = { k: rec.k, t: Math.floor(Number(rec.t) || 0), skill };
  if (typeof rec.ver === "string" && /^[A-Za-z0-9._-]{1,16}$/.test(rec.ver)) o.ver = rec.ver;
  if (/^[0-9a-f]{12}$/.test(String(rec.session ?? ""))) o.session = rec.session;
  if (/^[0-9a-f]{8}$/.test(String(rec.turn ?? ""))) o.turn = rec.turn;
  if (Number.isInteger(rec.n) && rec.n >= 0 && rec.n < 1e6) o.n = rec.n;
  if (SOURCES.includes(rec.src)) o.src = rec.src;
  if (rec.k === "miss" && Number.isFinite(rec.score)) o.score = Math.round(Math.min(1, Math.max(0, rec.score)) * 100) / 100;
  if (/^[0-9a-f]{12}$/.test(String(rec.h ?? ""))) o.h = rec.h;
  const line = (x) => JSON.stringify(x) + "\n";
  if (snippets && typeof rec.x === "string" && rec.x.trim()) {
    const x = rec.x.replace(/[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu, " ").replace(/\s+/g, " ").trim();
    for (let n = Math.min(SNIPPET_MAX, x.length); n > 0; n -= 5) {
      const withX = line({ ...o, x: x.slice(0, n) });
      if (Buffer.byteLength(withX) <= LINE_MAX) return withX;
    }
  }
  // Over the cap without a snippet: drop the optional fields, least useful first.
  for (const drop of [null, "ver", "turn", "h"]) {
    if (drop) delete o[drop];
    const l = line(o);
    if (Buffer.byteLength(l) <= LINE_MAX) return l;
  }
  return null;
}

/** The first line the log ever records leaves a marker, which is what lets the one-time notice (evolve/notice.mjs) show. */
function markActive(root) {
  try {
    const file = path.join(root, "state", "packs", "skill-log-active");
    if (fs.existsSync(file)) return;
    walkInside(root, ["state", "packs"], { create: true });
    fs.writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  } catch {
    // the notice just does not show
  }
}

/** Drop the oldest half of a full month file (whole lines), through a temp file and a rename. */
export function rotate(dir, file) {
  const text = fs.readFileSync(file, "utf8");
  const cut = text.indexOf("\n", Math.floor(text.length / 2));
  const keep = cut < 0 ? "" : text.slice(cut + 1);
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | O_NOFOLLOW, 0o600);
  try {
    fs.writeSync(fd, keep);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/** Months older than a year go when a new month file is made. */
export function pruneOld(dir, now) {
  const keepFrom = monthName(now - 365 * 86_400_000);
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) if (MONTH_RE.test(n) && n < keepFrom) fs.rmSync(path.join(dir, n), { force: true });
}

/**
 * Append one record. → { ok: true } | { ok: false, why }. Never throws. `mode` is what logMode said ("off" writes nothing).
 * A link anywhere in the path, a file that is not a plain single-link file, or a line that will not fit: nothing is written.
 */
export function appendUsage({ root, projectKey, rec, mode, now = Date.now() }) {
  try {
    if (mode !== "on" && mode !== "snippets") return { ok: false, why: "off" };
    const line = buildLine(rec, { snippets: mode === "snippets" });
    if (!line) return { ok: false, why: "no line" };
    const dir = walkInside(root, ["memory", LOG_STORE, projectKey], { create: true });
    const file = path.join(dir, monthName(rec.t ? rec.t * 1000 : now));
    let existed = true;
    try {
      fs.lstatSync(file);
    } catch {
      existed = false;
    }
    const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | O_NOFOLLOW, 0o600);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink > 1) return { ok: false, why: "not a plain file" };
      if (st.size + Buffer.byteLength(line) > MONTH_MAX) {
        fs.closeSync(fd);
        rotate(dir, file);
        const fd2 = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW, 0o600);
        try {
          fs.writeSync(fd2, line);
        } finally {
          fs.closeSync(fd2);
        }
        return { ok: true, rotated: true };
      }
      fs.writeSync(fd, line);
    } finally {
      try {
        fs.closeSync(fd);
      } catch {}
    }
    if (!existed) pruneOld(dir, now);
    markActive(root);
    return { ok: true };
  } catch (e) {
    return { ok: false, why: String(e?.message ?? e).slice(0, 80) };
  }
}

/**
 * The records of the newest `months` month files, oldest first, each line checked (a line that does not parse, or names a kind or a
 * skill this module would not write, is counted in `bad` and skipped). → { events, bad, files, newestMonth }
 */
export function readUsage({ root, projectKey, months = 3, now = Date.now(), maxBytes = MONTH_MAX }) {
  const out = { events: [], bad: 0, files: 0, newestMonth: null };
  let dir;
  try {
    dir = walkInside(root, ["memory", LOG_STORE, projectKey], { create: false });
  } catch {
    return out;
  }
  if (!dir) return out;
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => MONTH_RE.test(n)).sort();
  } catch {
    return out;
  }
  for (const n of names.slice(-months)) {
    let text;
    try {
      const fd = fs.openSync(path.join(dir, n), fs.constants.O_RDONLY | O_NOFOLLOW);
      try {
        const st = fs.fstatSync(fd);
        if (!st.isFile() || st.nlink > 1 || st.size > maxBytes + LINE_MAX) continue;
        text = fs.readFileSync(fd, "utf8");
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      continue;
    }
    out.files++;
    out.newestMonth = n.slice(0, 7);
    for (const l of text.split("\n")) {
      if (!l) continue;
      let r = null;
      try {
        r = JSON.parse(l);
      } catch {}
      if (!r || !KINDS.includes(r.k) || !safeSkillName(r.skill) || !Number.isFinite(r.t)) {
        out.bad++;
        continue;
      }
      out.events.push(r);
    }
  }
  return out;
}
