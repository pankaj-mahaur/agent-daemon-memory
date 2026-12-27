// The skill-description index (packs-2 plan 4.4, finding 6): which skills this project can see, as trigger words, so the prompt hook can
// score a prompt against them WITHOUT parsing a skill file.
//
//   <ad root>/state/packs/skill-index/<projectKey>.json   { format: 1, sig, built, roots: [dir], skills: [{ name, scope, ver?, tokens: [...] }] }
// (`roots`: the skill folders it was built from, so a hook can tell a SKILL.md inside one of them from a file merely called SKILL.md.)
//
// Only session start builds it (`refreshIndex`, the tail hook in evolve/hooks.mjs): it stats the skill folders, and rebuilds only when
// the stat signature (the file count and the newest mtime of every skill folder) changed. The prompt hook only READS it (`readIndex`):
// one small file, no skill parsing, no git, no SQLite. A skill added mid-session is therefore invisible to miss detection until the next
// session start; `packs skills stats` prints the index age.
//
// Folders read: the project's .claude/skills and .agents/skills, the user's skills, the plugin's own skills (CLAUDE_PLUGIN_ROOT), the
// newest version of every installed plugin's skills, and Codex's skills. A skill's name is its front matter `name` (else the folder).
// Only names, scopes, versions and trigger words are kept: no skill body.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { skillTokens } from "./trigger-score.mjs";
import { readTextInside, writeTextInside } from "./store.mjs";

export const INDEX_FORMAT = 1;
export const INDEX_MAX_BYTES = 768 * 1024;
export const MAX_SKILLS = 400;
const HEAD_BYTES = 12 * 1024;
const MAX_SKILL_WORDS = 80;
const REL = ["state", "packs", "skill-index"];

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** The skill folders to scan: [{ scope, dir }]. Pure about the environment it is given. */
export function skillRoots({ cwd, env = process.env } = {}) {
  const roots = [];
  if (cwd) roots.push({ scope: "project", dir: path.join(path.resolve(cwd), ".claude", "skills") });
  // The other host's project skills. Only when there, so a project without them keeps its index.
  if (cwd && isDir(path.join(path.resolve(cwd), ".agents", "skills"))) roots.push({ scope: "project", dir: path.join(path.resolve(cwd), ".agents", "skills") });
  roots.push({ scope: "user", dir: path.join(claudeConfigDir({ env }), "skills") });
  const pluginRoot = typeof env.CLAUDE_PLUGIN_ROOT === "string" && path.isAbsolute(env.CLAUDE_PLUGIN_ROOT) ? env.CLAUDE_PLUGIN_ROOT : null;
  if (pluginRoot) roots.push({ scope: "plugin", dir: path.join(pluginRoot, "skills") });
  // Installed plugins: <config>/plugins/cache/<marketplace>/<plugin>/<version>/skills, the newest version of each plugin.
  const cache = path.join(claudeConfigDir({ env }), "plugins", "cache");
  try {
    for (const m of fs.readdirSync(cache)) {
      for (const p of fs.readdirSync(path.join(cache, m))) {
        let best = null;
        for (const v of fs.readdirSync(path.join(cache, m, p))) {
          const d = path.join(cache, m, p, v);
          const sk = path.join(d, "skills");
          if (!isDir(sk)) continue;
          const t = fs.statSync(d).mtimeMs;
          if (!best || t > best.t) best = { t, dir: sk };
        }
        if (best) roots.push({ scope: "plugin", dir: best.dir });
      }
    }
  } catch {
    // no plugin cache
  }
  roots.push({ scope: "codex", dir: path.join(codexHomeDir({ env }), "skills") });
  // The same folder through two names counts once.
  const seen = new Set();
  return roots.filter((r) => {
    let real = r.dir;
    try {
      real = fs.realpathSync(r.dir);
    } catch {}
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  });
}

/** [{ scope, dir, name, file, mtimeMs }] for every `<root>/<name>/SKILL.md` that exists (one stat each). */
function listSkillFiles(roots) {
  const out = [];
  for (const { scope, dir } of roots) {
    let names = [];
    try {
      names = fs.readdirSync(dir).sort();
    } catch {
      continue;
    }
    for (const name of names) {
      if (name.startsWith(".")) continue;
      const file = path.join(dir, name, "SKILL.md");
      try {
        const st = fs.statSync(file);
        if (st.isFile()) out.push({ scope, dir, name, file, mtimeMs: st.mtimeMs });
      } catch {
        // not a skill folder
      }
      if (out.length >= MAX_SKILLS) return out;
    }
  }
  return out;
}

/** The stat signature of the skill folders: the file count and the newest mtime of each, hashed. */
export function indexSignature(roots) {
  const files = listSkillFiles(roots);
  const h = createHash("sha256");
  for (const r of roots) {
    const mine = files.filter((f) => f.dir === r.dir);
    h.update(`${r.scope}:${r.dir}:${mine.length}:${mine.reduce((m, f) => Math.max(m, f.mtimeMs), 0)}\n`);
  }
  return { sig: h.digest("hex").slice(0, 16), files };
}

function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text).replace(/^﻿/, ""));
  return m ? m[1].replace(/\r/g, "") : "";
}
function field(fm, key) {
  const hit = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(fm);
  if (!hit) return "";
  let v = hit[1].trim();
  if (/^[|>][+-]?$/.test(v)) {
    const lines = [];
    for (const l of fm.slice(hit.index + hit[0].length + 1).split("\n")) {
      if (/^\s+\S/.test(l)) lines.push(l.trim());
      else break;
    }
    v = lines.join(" ");
  }
  return v.replace(/^["']|["']$/g, "");
}

/** The head of a skill file's text (at most HEAD_BYTES), or null when it cannot be read. */
function readHead(file) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.alloc(HEAD_BYTES);
      return buf.toString("utf8", 0, fs.readSync(fd, buf, 0, HEAD_BYTES, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

/** The trigger fields of a skill's text: { name, description, whenToUse, triggers, ver }. `fallbackName`: the folder, when the front matter has none. */
export function metaOfText(text, fallbackName = "") {
  const fm = frontMatter(text);
  const name = field(fm, "name").trim() || fallbackName;
  const description = field(fm, "description");
  const whenToUse = field(fm, "when_to_use");
  const triggers = [...`${description} ${whenToUse}`.matchAll(/["“']([^"”']{3,60})["”']/g)].map((x) => x[1]);
  return { name: name.slice(0, 64), description, whenToUse, triggers, ver: field(fm, "version").trim() };
}

/** One skill file → { name, scope, ver?, tokens } (reads the head of the file only). */
function entryOf(f) {
  const head = readHead(f.file);
  if (head === null) return null;
  const m = metaOfText(head, f.name);
  const e = { name: m.name, scope: f.scope, tokens: skillTokens({ name: m.name, description: m.description, whenToUse: m.whenToUse, triggers: m.triggers }) };
  if (/^[A-Za-z0-9._-]{1,16}$/.test(m.ver)) e.ver = m.ver;
  return e;
}

/**
 * Every skill this project can see, with the fields the trigger scorer and the eval sets read (E2): [{ name, scope, file, description,
 * whenToUse, triggers, tokens }]. The same folders and the same head-of-file reading as the index; a tool or CLI call, never a hook.
 */
export function skillMetas({ cwd, env = process.env } = {}) {
  const out = [];
  for (const f of listSkillFiles(skillRoots({ cwd, env }))) {
    const head = readHead(f.file);
    if (head === null) continue;
    const m = metaOfText(head, f.name);
    out.push({ name: m.name, scope: f.scope, file: f.file, description: m.description, whenToUse: m.whenToUse, triggers: m.triggers, tokens: skillTokens(m) });
  }
  return out;
}

/** Read the index: → { format, sig, built, skills } or null (absent, unreadable, a format this code does not know). Hook-safe. */
export function readIndex({ root, projectKey }) {
  try {
    const r = readTextInside(root, REL, `${projectKey}.json`, { maxBytes: INDEX_MAX_BYTES });
    if (!r.ok) return null;
    const j = JSON.parse(r.text);
    if (j?.format !== INDEX_FORMAT || !Array.isArray(j.skills)) return null;
    j.roots = Array.isArray(j.roots) ? j.roots.filter((r) => typeof r === "string").slice(0, 32) : [];
    return j;
  } catch {
    return null;
  }
}

/**
 * Build the index when its signature changed. → { built: boolean, count, sig } and never throws.
 * Session start is the only caller (a stat of each skill file and, on a change, a read of each head).
 */
export function refreshIndex({ root, projectKey, cwd, env = process.env, now = Date.now() }) {
  try {
    const roots = skillRoots({ cwd, env });
    const { sig, files } = indexSignature(roots);
    const cur = readIndex({ root, projectKey });
    if (cur && cur.sig === sig) return { built: false, count: cur.skills.length, sig };
    const skills = files.map(entryOf).filter(Boolean);
    // No skill and no index yet: nothing to keep (a home with no skills is left exactly as it was).
    if (!skills.length && !cur) return { built: false, count: 0, sig };
    const rootDirs = roots.map((r) => r.dir);
    let kept = skills;
    let text = JSON.stringify({ format: INDEX_FORMAT, sig, built: now, roots: rootDirs, skills: kept });
    // Over the cap: shorten the trigger words, then drop skills from the tail, until it fits. It always fits in the end, so a big folder is
    // never rebuilt at every session start for nothing.
    for (let cap = MAX_SKILL_WORDS; Buffer.byteLength(text) > INDEX_MAX_BYTES && cap > 4; cap = Math.floor(cap / 2)) {
      kept = skills.map((e) => ({ ...e, tokens: e.tokens.slice(0, cap) }));
      text = JSON.stringify({ format: INDEX_FORMAT, sig, built: now, roots: rootDirs, skills: kept });
    }
    while (Buffer.byteLength(text) > INDEX_MAX_BYTES && kept.length > 1) {
      kept = kept.slice(0, Math.floor(kept.length * 0.8));
      text = JSON.stringify({ format: INDEX_FORMAT, sig, built: now, roots: rootDirs, skills: kept });
    }
    writeTextInside(root, REL, `${projectKey}.json`, text, { maxBytes: INDEX_MAX_BYTES });
    return { built: true, count: skills.length, sig };
  } catch (e) {
    return { built: false, count: 0, sig: null, why: String(e?.message ?? e).slice(0, 80) };
  }
}

/** Age of the index in whole minutes, or null with no index. */
export const indexAgeMinutes = (idx, now = Date.now()) => (idx && Number.isFinite(idx.built) ? Math.max(0, Math.round((now - idx.built) / 60_000)) : null);

export const INDEX_REL = REL;
