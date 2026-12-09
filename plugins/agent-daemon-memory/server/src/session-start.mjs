// Session start for the memory product (plan L6): drains the learning journal, then
// injects this project's session brief and the user's cross-project profile, within
// one token budget. Nothing else: no constitution, no other tools' rules or
// CLAUDE.md (the host loads those), no digest sweep. ad adds its own context from
// its own dispatcher.
//
// Output schema (when outputJson):
//   { "systemMessage"?: string, "hookSpecificOutput": { "hookEventName": "SessionStart", "additionalContext": "<markdown>" } }

import { buildUserRepresentation, representationToMarkdown } from "./memory/episodic.mjs";
import { hookProjectKeys } from "./memory/scope.mjs";
import { drainJournal } from "./hooks/journal-drain.mjs";
import { profileNeutralizer, safeNoteText } from "./memory/render-safe.mjs";
import { PRODUCT, command as pinned } from "./product.mjs";
import { UNTRUSTED_LINE, estimateTokens, BRIEF_BUDGET } from "./memory/recall-render.mjs";
import { SESSION_START_TAIL, TAIL_HOOK_MAX_MS } from "./hooks/step-table.mjs";

// Plan L6 (01 §7): the whole session-start injection, in estimated tokens.
const PRODUCT_BUDGET = BRIEF_BUDGET;

/**
 * @param {{ cwd: string, outputJson?: boolean, verbose?: boolean, sessionId?: string, source?: string|null,
 *           systemMessage?: string, host?: string|null, recall?: boolean, review?: string|null,
 *           now?: number, spawnContextJob?: Function, verifyEngine?: boolean, tail?: {name: string, run: Function}[],
 *           packLines?: {pack: string, item: object}[] }} opts
 *   verifyEngine: whether the verify engine ships (default: detected; tests set it)
 *   tail: tail hooks (default SESSION_START_TAIL, hooks/step-table.mjs): see below
 *   packLines: the pack group's providers (default: the packs registry; tests inject their own)
 */
export async function runSessionStart(opts) {
  const sections = [];

  // 0. Drain the learning-journal (continuous-extraction buffer from
  //    UserPromptSubmit hooks in prior sessions) into memory + episodic
  //    SQLite. Idempotent + fail-safe — never blocks session start.
  //    Surface a brief note when learnings were drained so the next session
  //    knows what landed.
  try {
    const drain = await drainJournal({
      cwd: opts.cwd,
      verbose: opts.verbose
    });
    if (drain.ok && drain.drained > 0 && drain.applied) {
      const a = drain.applied;
      const parts = [];
      if (a.memoryProjectAppended) parts.push(`${a.memoryProjectAppended} → activeContext.md`);
      if (a.memoryGlobalAppended)  parts.push(`${a.memoryGlobalAppended} → ~/.agent-daemon/user.md`);
      if (a.proposalsQueued)       parts.push(`${a.proposalsQueued} queued for review`);
      const detail = parts.length > 0 ? parts.join(", ") : "episodic only";
      sections.push([
        `<!-- continuous-extraction drain -->`,
        `## Carried over from prior session(s)`,
        ``,
        `${drain.drained} learning(s) captured by UserPromptSubmit hooks were applied: ${detail}.`,
        a.proposalsQueued ? `Some wait for your review: ${pinned("review")}.` : null
      ].filter((l) => l !== null).join("\n"));
    }
  } catch { /* fail-safe — never block session-start */ }

  // Self-protection switched off by the user (`protect off`): one line, every session.
  try {
    const { adRoot } = await import("./ad-root.mjs");
    const { offNotice } = await import("./hooks/self-protect-switch.mjs");
    const note = offNotice({ root: adRoot(), now: opts.now ?? Date.now(), product: PRODUCT.displayName });
    if (note) sections.unshift(`<!-- self-protection off -->\n${note}.`);
  } catch { /* fail-safe — never block session-start */ }

  // 4c. The session brief (plan L6): this project's learnings, ranked against the
  //     cached repo context, tagged, within its budget — the only channel for them.
  //     Claimed once per session and event, so two entries never both send it.
  const shownIds = [];
  // The memory scope for this folder (memory/scope.mjs): [] for home, a root,
  // a system folder or ad's own folders, and for a key two folders share.
  const memKeys = await hookProjectKeys(opts.cwd).catch(() => []);
  let brief = null;
  // Recall off for this project, or not a host that honours it: none of it here.
  let deliver = false;
  // Recall mode says off for this project (not just "no store"): the pack group stays out too (packs-2 D11).
  let modeOff = false;
  if (memKeys.length && opts.recall !== false) {
    try {
      const { db } = await import("./memory/episodic.mjs");
      const { recallMode, briefAllowed } = await import("./memory/recall-mode.mjs");
      const { isProjectId } = await import("./memory/projects.mjs");
      const handle = await db();
      const allowed = briefAllowed(recallMode(handle, memKeys.find(isProjectId) ?? null));
      deliver = Boolean(handle) && allowed;
      modeOff = Boolean(handle) && !allowed;
    } catch {
      deliver = false;
    }
  }
  if (deliver) {
    try {
      const { db } = await import("./memory/episodic.mjs");
      const { sessionBrief } = await import("./memory/session-recall.mjs");
      const handle = await db();
      brief = await sessionBrief(handle, {
        cwd: opts.cwd,
        keys: memKeys,
        product: PRODUCT.displayName,
        review: opts.review ?? null,
        budget: PRODUCT_BUDGET - 120,
        now: opts.now ?? Date.now(),
        ...(opts.spawnContextJob !== undefined ? { spawn: opts.spawnContextJob } : {}),
      });
      if (brief) shownIds.push(...brief.ids);
    } catch {
      // the store or the context is unreadable: no brief this time
    }
  }
  // 5b. User representation — the deterministic "how this user works" rollup
  //     (Honcho-inspired, no LLM): global facts and global notes, grouped (plan L6:
  //     this project's learnings come only through the brief). Sent with the brief.
  let profileText = null;
  let profileItems = [];
  if (deliver) {
    try {
      // Global facts and notes only: this project's learnings come through the brief, tagged.
      const profile = await buildUserRepresentation({ projectKeys: memKeys, scope: "global" });
      const md = representationToMarkdown(profile, { compact: true, neutralize: profileNeutralizer(profile) });
      if (md) {
        profileText = `## How this user works\n\n${UNTRUSTED_LINE}\n\n${md}`;
        profileItems = profile.items ?? [];
      }
    } catch {
      // SQLite optional — silent skip
    }
  }
  // Verification discovery (verification plan D15): one line, once per project and
  // host, only where the brief is delivered, the host has the command and the engine
  // ships. Marked shown only once the delivered output holds it (below).
  let discovery = null;
  if (deliver) {
    try {
      const { isProjectId } = await import("./memory/projects.mjs");
      const { pendingDiscovery } = await import("./memory/verify-discovery.mjs");
      discovery = pendingDiscovery({ key: memKeys.find(isProjectId) ?? memKeys[0], host: opts.host ?? null, now: opts.now ?? Date.now(), ...(opts.verifyEngine !== undefined ? { engine: opts.verifyEngine } : {}) });
      if (discovery) sections.push(discovery.line);
    } catch { /* fail-safe: no line */ }
  }
  // Claimed just before printing (plan L6, decision 8): another entry of this same start
  // already sent the learnings → none here.
  if ((brief || profileText) && !(await import("./memory/recall-deliver.mjs")).claimDelivery({ session: opts.sessionId ?? null, event: "session.start", what: opts.source ?? "" })) {
    brief = null;
    profileText = null;
    profileItems = [];
    shownIds.length = 0;
  }
  // The memory product: the whole injection within its token budget — the brief first,
  // then the drain note and "how this user works" in what is left.
  const briefSections = brief ? [brief.text] : [];
  const profileSections = profileText ? [`<!-- user profile -->\n${profileText}`] : [];
  const { output: combined, stats: budgetStats } = renderTokenBudget([
    { label: "brief", sections: briefSections },
    { label: "warnings", sections },
    { label: "recent-learnings", sections: profileSections },
  ], PRODUCT_BUDGET);

  if (discovery && combined.includes(discovery.line)) await discovery.commit().catch(() => false);

  // Local counters: only the learnings the output really holds (a cut can drop some;
  // the profile shows 3 per bucket). Prompt recall's dedupe and /recall read these.
  {
    const sent = new Set();
    for (const id of shownIds) if (combined.includes(`- #${id} `)) sent.add(id);
    for (const it of profileItems) if (combined.includes(safeNoteText(it.text, { origin: it.origin }).replace(/\s+/g, " ").trim().slice(0, 40))) sent.add(it.id);
    shownIds.length = 0;
    shownIds.push(...sent);
  }
  if (shownIds.length) {
    try {
      const { db } = await import("./memory/episodic.mjs");
      const { recordInjections } = await import("./memory/metrics.mjs");
      const { hostId } = await import("./memory/host-ids.mjs");
      const { hookHost } = await import("./hooks/io.mjs");
      recordInjections(await db(), { captureRef: opts.sessionId || null, keys: memKeys, ids: [...new Set(shownIds)], surface: "session-start", host: hostId(hookHost()) });
    } catch {
      // local counters only
    }
  }

  // Retrieval telemetry (SQLite retrieval_events, source session-start): what was
  // considered, injected, cut. recall doctor and stats() read it. Best-effort.
  try {
    await recordSessionStartTelemetry(opts, budgetStats);
  } catch { /* telemetry must never block session start */ }

  // Tail hooks (packs-2 3.5): lines appended after the token budget, so capTokens never sees them. Each is { name, run({opts, text}) }
  // → a string, or null for nothing. One that throws or is slow adds nothing. The pack group is the first (src/packs/session-group.mjs; nothing while no pack has a line). (Not run when ad's own entry owns session start: see step-table.mjs.)
  let out = combined;
  for (const hook of opts.tail ?? SESSION_START_TAIL) {
    let timer;
    // Each hook has a time cap (TAIL_HOOK_MAX_MS): a slow one adds nothing. The cap also aborts `signal`, so a hook that is still
    // running (the pack group claims a marker and marks its notice shown) does neither once its output has been dropped.
    const ctrl = new AbortController();
    try {
      const cap = new Promise((resolve) => (timer = setTimeout(() => (ctrl.abort(), resolve(null)), TAIL_HOOK_MAX_MS)));
      const more = await Promise.race([hook.run({ opts, text: out, recallOff: modeOff || opts.recall === false, signal: ctrl.signal }), cap]);
      if (typeof more === "string" && more.trim()) out = out ? `${out}\n${more}` : more;
    } catch {
      // a tail hook never breaks session start
    } finally {
      clearTimeout(timer);
    }
  }

  // opts.write: where the output goes (the in-process dispatcher collects it); else stdout.
  const write = typeof opts.write === "function" ? opts.write : (t) => process.stdout.write(t);
  if (opts.outputJson) {
    write(JSON.stringify({
      ...(opts.systemMessage ? { systemMessage: opts.systemMessage } : {}),
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: out
      }
    }));
  } else {
    write(out);
    write("\n");
  }

  if (opts.verbose) {
    process.stderr.write(`agent-daemon: loaded ${sections.length} context sections (${Buffer.byteLength(combined, "utf8")} bytes)\n`);
  }

  return 0;
}

/** The text cut at a line boundary to at most maxTokens estimated tokens (recall-render.mjs). */
function capTokens(text, maxTokens) {
  if (estimateTokens(text) <= maxTokens) return text;
  const out = [];
  let used = 0;
  for (const line of String(text).split("\n")) {
    const cost = estimateTokens(line) + 1;
    if (used + cost > maxTokens) break;
    out.push(line);
    used += cost;
  }
  return out.join("\n");
}

/** Groups in order within one token budget, each cut at a line; the same stats as renderPrioritizedContext. */
function renderTokenBudget(groups, budget) {
  let output = "";
  const stats = [];
  for (const group of groups) {
    const text = group.sections.join("\n\n---\n\n");
    if (!text) continue;
    const sep = output ? "\n\n---\n\n" : "";
    const left = budget - estimateTokens(output + sep);
    const chunk = left > 0 ? capTokens(text, left) : "";
    if (chunk) output += sep + chunk;
    stats.push({ label: group.label, bytesIn: Buffer.byteLength(text, "utf8"), bytesKept: Buffer.byteLength(chunk, "utf8"), truncated: chunk.length < text.length });
  }
  return { output, stats };
}

/**
 * One SQLite retrieval_events row for this session-start render (no file under the
 * repository: plan L6). Exported for tests.
 */
export async function recordSessionStartTelemetry(opts, budgetStats) {
  if (!opts.cwd || !budgetStats || budgetStats.length === 0) return;
  const consideredBytes = budgetStats.reduce((a, g) => a + g.bytesIn, 0);
  const injectedBytes = budgetStats.reduce((a, g) => a + g.bytesKept, 0);
  const truncated = budgetStats.some((g) => g.truncated);
  try {
    const { recordRetrievalEvent } = await import("./memory/episodic.mjs");
    await recordRetrievalEvent({ sessionId: opts.sessionId, cwd: opts.cwd, source: "session-start", consideredBytes, injectedBytes, truncated, groups: budgetStats });
  } catch { /* best-effort */ }
}
