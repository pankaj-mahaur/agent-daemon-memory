// The skill usage log's hook side (packs-2 plan 4.4, E1). Three entry points, all fail-open (a throw adds nothing) and all node-only:
// no SQLite, no git, no model, no network. A hook reads the settings, the session scratch and the index; it never parses a skill file.
//
//   skillLogStep(ctx)      skill.use row (Claude only): a Skill tool call, a typed /skill (UserPromptExpansion) and a SKILL.md Read
//                          append one `fire` line. Registered `own: true`, so an ad install that has its own skill-use never double-runs it.
//   promptObserver         prompt.submit typed-handler row that never claims a prompt: it counts the turn, hashes the prompt, judges the
//                          last turn's miss candidate, writes a `corr` line when the user corrects within 3 turns of a fire, and holds a
//                          new miss candidate (a skill the prompt scores high against while none fired). Codex: a typed `$name` is a fire.
//   refreshTail            session.start tail hook: the index's only builder, plus the old scratch files' sweep.
//
// With evolve.log=off (or packs.enabled=off) every one of them returns before it reads or writes anything else.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { isHigh, promptScore, promptTokens } from "../trigger-score.mjs";
import { INDEX_REL, readIndex, refreshIndex } from "../skill-index.mjs";
import { appendUsage, bareName, logMode, safeSkillName, sha12, sha8 } from "./log.mjs";
import { promptHash, readState, sweepState, writeState } from "./state.mjs";
import { purgeSnippetCases } from "./evalpurge.mjs";
import { redactSecrets } from "../../security/secret-patterns.mjs";

/** A correction counts against a skill fired this many turns back or fewer. */
export const CORRECTION_TURNS = 3;
const SKILL_FILE = "SKILL.md";

const nowSec = (now) => Math.floor(now / 1000);

/** The skill a hook payload fires: { name, src } or null. Claude Code payloads (spike S2). */
export function firedBy(input) {
  const ev = String(input?.hook_event_name ?? "");
  if (ev === "UserPromptExpansion") {
    if (String(input?.expansion_type ?? "") !== "slash_command") return null;
    const name = safeSkillName(String(input?.command_name ?? ""));
    return name ? { name, src: "slash" } : null;
  }
  const tool = String(input?.tool_name ?? "");
  if (tool === "Skill") {
    const name = safeSkillName(String(input?.tool_input?.skill ?? ""));
    return name ? { name, src: "tool" } : null;
  }
  if (tool === "Read") {
    const file = String(input?.tool_input?.file_path ?? "");
    if (path.basename(file) !== SKILL_FILE) return null;
    const name = safeSkillName(path.basename(path.dirname(file)));
    return name ? { name, src: "read", file } : null;
  }
  return null;
}

const sameSkill = (a, b) => bareName(a) === bareName(b);

const lookupVer = (idx, name) => idx?.skills?.find((s) => s.name === name || s.name === bareName(name))?.ver;
const lookupKnown = (idx, name) => Boolean(idx?.skills?.some((s) => s.name === name || s.name === bareName(name)));

/** Is this SKILL.md inside one of the skill folders the index was built from? (A file called SKILL.md anywhere else is not a skill.) */
function underRoot(idx, file) {
  try {
    const dir = path.dirname(path.dirname(path.resolve(file)));
    let real = dir;
    try {
      real = fs.realpathSync(dir);
    } catch {}
    return (idx?.roots ?? []).some((r) => r === dir || r === real);
  } catch {
    return false;
  }
}

function context(input, env, create = false) {
  const mode = logMode({ env });
  if (mode === "off") return null;
  const cwd = String(input?.cwd || env.CLAUDE_PROJECT_DIR || "");
  const sid = String(input?.session_id ?? "");
  if (!cwd || !sid) return null;
  const projectKey = packProjectKey(cwd, { create, env });
  if (!projectKey) return null;
  return { mode, root: adRoot({ env }), projectKey, session: sha12(sid), cwd };
}

/** skill.use row body. */
export async function skillLogStep(ctx) {
  try {
    const env = ctx.env ?? process.env;
    const input = ctx.input;
    if (ctx.host && ctx.host !== "claude") return;
    const fired = firedBy(input);
    if (!fired) return;
    const c = context(input, env);
    if (!c) return;
    const now = ctx.now ?? Date.now();
    const st = readState(c.root, c.session);
    if (c.mode !== "snippets") st.x = undefined;
    const turn = input?.prompt_id ? sha8(input.prompt_id) : undefined;
    // The same skill twice in one turn (a /skill whose file the model then reads, `user:foo` and `foo`) is one fire.
    if (st.fires.some((f) => sameSkill(f.skill, fired.name) && f.n === st.n)) return;
    // Only a skill this project can see is logged: a name the index knows, or a SKILL.md inside one of the folders it was built from. A made-up
    // name (a Skill call with an invented argument, a typed /word) or a file called SKILL.md elsewhere is not a skill fire.
    const idx = readIndex({ root: c.root, projectKey: c.projectKey });
    if (!(lookupKnown(idx, fired.name) || (fired.src === "read" && underRoot(idx, fired.file)))) return;
    appendUsage({ root: c.root, projectKey: c.projectKey, mode: c.mode, now, rec: { k: "fire", t: nowSec(now), skill: fired.name, ver: lookupVer(idx, fired.name), session: c.session, turn, n: st.n, src: fired.src, h: st.h ?? undefined, x: st.x } });
    st.seq++;
    st.fires.push({ skill: fired.name, n: st.n, seq: st.seq });
    st.pk = c.projectKey;
    writeState(c.root, c.session, st);
  } catch {
    // a log line is never worth a broken tool call
  }
}

/** The first words of a prompt for the snippets mode only: secrets redacted, whitespace collapsed. */
const sentence = (s, n = 60) => redactSecrets(String(s ?? "").slice(0, 400)).text.replace(/\s+/g, " ").trim().slice(0, n);

/** The `$name` a Codex prompt starts with, or null. */
const codexName = (prompt) => safeSkillName(/^\s*\$([A-Za-z0-9][A-Za-z0-9._:-]{0,63})(?:\s|$)/.exec(prompt)?.[1] ?? "");
/** The `/name` a Claude prompt starts with (a typed skill: its fire is the UserPromptExpansion's, not scored as a prompt). */
const slashName = (prompt) => /^\s*\/[A-Za-z0-9]/.test(prompt);

/** prompt.submit observer: counts, hashes, judges, notes corrections. Never claims the prompt. */
async function observe(prompt, host, source, ctx = {}) {
  try {
    const env = ctx.env ?? process.env;
    if (source && source.typed === false) return;
    // Claude: only the plugin's own entry sees the fires (its hooks.json has the skill rows), so only it may judge misses; an ad-only
    // install would log a miss for every skill that did fire. Codex has no fire hooks: a typed `$name` is all it shows.
    if (host !== "codex" && ctx.plugin !== true) return;
    const input = ctx.input ?? {};
    const c = context(input, env);
    if (!c) return;
    const text = String(prompt ?? "");
    const now = ctx.now ?? Date.now();
    const st = readState(c.root, c.session);
    // Two entries of one install (the plugin's and setup's) may both run this handler for one prompt: the same prompt within 3 s is one.
    const h = promptHash(c.root, text);
    if (st.lastH === h && now - (st.lastMs ?? 0) < 3000) return;
    st.lastH = h;
    st.lastMs = now;
    st.pk = c.projectKey;
    const snippets = c.mode === "snippets";
    const log = (rec) => appendUsage({ root: c.root, projectKey: c.projectKey, mode: c.mode, now, rec: { t: nowSec(now), session: c.session, ...rec } });

    // 1. The last turn's miss candidate: still no fire since it was held means the skill was missed.
    if (st.pending) {
      if (st.pending.seq === st.seq) log({ k: "miss", skill: st.pending.skill, score: st.pending.score, n: st.pending.n, h: st.pending.h });
      st.pending = null;
    }

    // 2. This is a new turn.
    st.n++;
    st.h = h;
    st.x = snippets ? sentence(text) : undefined;
    const turn = input.prompt_id ? sha8(input.prompt_id) : undefined;

    // 3. A correction within CORRECTION_TURNS of a fire is an outcome for those skills.
    // One correction line per fire: a fire already corrected is not counted again by a later correction, and `user:foo` and `foo` are one skill.
    const recent = st.fires.filter((f) => !f.c && st.n - f.n >= 1 && st.n - f.n <= CORRECTION_TURNS);
    if (recent.length && text.length < 4000) {
      const { extractFromText } = await import("../../hooks/extractors.mjs");
      const hit = extractFromText(text, { speaker: "user", maxLearnings: 4 }).find((l) => (l.type === "correction" || l.type === "gotcha") && l.confidence >= 0.55);
      if (hit) {
        const done = new Set();
        for (const f of recent) {
          f.c = true;
          if (done.has(bareName(f.skill))) continue;
          done.add(bareName(f.skill));
          log({ k: "corr", skill: f.skill, n: st.n, turn, h: st.h });
        }
      }
    }

    // 4. Codex: a typed `$name` is the only fire it shows (no Skill tool hook there).
    if (host === "codex") {
      const name = codexName(text);
      // Only a name the index knows is a skill ("$PATH is wrong" is not a fire).
      const idx = name ? readIndex({ root: c.root, projectKey: c.projectKey }) : null;
      if (name && lookupKnown(idx, name) && !st.fires.some((f) => sameSkill(f.skill, name) && f.n === st.n)) {
        log({ k: "fire", skill: name, ver: lookupVer(idx, name), n: st.n, src: "slash", h: st.h, x: st.x });
        st.seq++;
        st.fires.push({ skill: name, n: st.n, seq: st.seq });
      }
    }

    // 5. Miss candidate: a typed skill (/name, $name) is a fire, not a miss; otherwise the best skill this prompt scores high against.
    if (!slashName(text) && !codexName(text)) {
      const idx = readIndex({ root: c.root, projectKey: c.projectKey });
      if (idx?.skills?.length) {
        const words = promptTokens(text);
        let best = null;
        for (const s of idx.skills) {
          const sc = promptScore(words, s.tokens);
          if (!best || sc.score > best.score || (sc.score === best.score && sc.shared > best.shared)) best = { name: s.name, ...sc };
        }
        if (best && isHigh(best, words.length) && safeSkillName(best.name)) st.pending = { skill: best.name, score: Math.round(best.score * 100) / 100, seq: st.seq, n: st.n, h: st.h };
      }
    }
    writeState(c.root, c.session, st);
  } catch {
    // never breaks a prompt
  }
}

/** Is this prompt one of the plugin's own typed commands that a pack handler answers (the plan's, the handoff's)? */
export async function firstPartyTyped(prompt, host) {
  try {
    const text = String(prompt ?? "");
    if (!/plan|handoff/i.test(text)) return false;
    const { parsePlanCommand } = await import("../plan/command.mjs");
    if (parsePlanCommand(text, host) !== null) return true;
    const { PRODUCT } = await import("../../product.mjs");
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, (c) => "\\" + c);
    return new RegExp("^\\s*(?:/" + esc(PRODUCT.plugin) + ":handoff|\\$" + esc(PRODUCT.package) + "-handoff)(?:\\s|$)", "i").test(text);
  } catch {
    return false;
  }
}

/** The typed-handler row (hooks/step-table.mjs TYPED_HANDLERS): `match` does the work and answers false, so no prompt is ever claimed. */
export const promptObserver = Object.freeze({
  name: "skill-log-prompt",
  own: true,
  match: async (prompt, host, source, ctx) => {
    // A first-party typed command (a plan form, a handoff form) is never observed: its text (a plan approve's code) must not be counted, hashed or
    // kept. (The handler order already makes the observer last, and a claimed prompt ends the loop; this holds if the order ever changes.)
    if (await firstPartyTyped(prompt, host)) return false;
    await observe(prompt, host, source, ctx ?? {});
    return false;
  },
});

/** session.start tail hook: build the index when the skill folders changed; sweep old scratch. Always answers null (it adds no text). */
export async function refreshTail({ opts, env = process.env } = {}) {
  try {
    const root = adRoot({ env });
    // The scratch goes whatever the mode: old files after two days, and every one when the log is off (nothing of it is kept then).
    const mode = logMode({ env });
    sweepState(root, { all: mode === "off" });
    const cwd = String(opts?.cwd ?? "");
    const projectKey = cwd ? packProjectKey(cwd, { create: false, env }) : null;
    // Real-prompt eval cases go with the opt-in: without `snippets` (off included) they are taken out of the stored sets (E2).
    if (projectKey && mode !== "snippets") purgeSnippetCases({ root, projectKey });
    if (mode === "off" || !projectKey) return null;
    refreshIndex({ root, projectKey, cwd, env });
  } catch {
    // session start never waits on it
  }
  return null;
}

export { INDEX_REL };
