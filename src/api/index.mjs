// The public API (docs/api.md): the only surface a host app (ad) imports. It wraps the
// package's own modules and never reimplements them; everything not named here stays private.
// Changing a name or an arity here needs an API_VERSION bump (test/api-contract.test.mjs).

import os from "node:os";
import path from "node:path";
import { createContext, withContext } from "../env/context.mjs";
import { open as openStore, schemaState, SCHEMA_VERSION } from "../memory/sqlite.mjs";
import {
  projectSlug, writeLearning, withDb, upsertSession, sessionDigestInfo, isSessionDigested, latestDigestedAt,
  SETTLED_DIGEST_STATUSES, recordSkillExecution, sampleSkillExecutions, findSkillsNeedingEvolution,
  recordRouteAdvice, correlateRouteInvocation, routeAdviceStats, stats as storeStats, projectStats,
  searchLearnings, listRecentLearnings, buildUserRepresentation, representationToMarkdown,
} from "../memory/episodic.mjs";
import { projectDataDir, ensureIgnoreFile } from "../memory/project-dir.mjs";
import { recallRows, pendingRows } from "../memory/recall.mjs";
import { hookProjectKeys } from "../memory/scope.mjs";
import { projectIdOf, markOwnFolder, ownFolderIsUsers } from "../memory/projects.mjs";
import { listRules, pauseRules, removeRule } from "../memory/rules-service.mjs";
import { afterReview } from "../memory/rules-finish.mjs";
import { loadGuards } from "../hooks/guards.mjs";
import { acceptLearning, discardReviewed, reviewToken, archiveLearning } from "../memory/review-service.mjs";
import { reviewGuard, runInteractiveReview, promoteFact } from "../review.mjs";
import { gateEnv, testSeams } from "../memory/gate-env.mjs";
import { applyLearnings, resolveProjectMemoryPath } from "../digest/apply.mjs";
import { classify } from "../digest/classify.mjs";
import { appendSessionLog, buildEntry as buildSessionLogEntry } from "../digest/session-log.mjs";
import { neutralizeText, screenLearning, stripPrivate } from "../digest/sanitize.mjs";
import { isGeneratedPrompt } from "../hooks/generated-prompts.mjs";
import { isInjectedContext } from "../hooks/typed-text.mjs";
import { reviewCounts } from "../memory/reminder.mjs";
import { slugCollides, readsAsInstruction, runSafetyScan, safetyScanDone } from "../memory/safety.mjs";
import { runMemoryMaintenance } from "../memory/maintenance.mjs";
import { launcherFile, readGuard, guardIntact } from "../memory/launch/dists.mjs";
import { HOOK_PATH } from "../hooks/routes.mjs";
import { doctor as runDoctor } from "../memory-install/doctor.mjs";
import { exportStore, importStore, inspect as inspectStore } from "../memory/portability.mjs";
import { isReviewToken } from "../memory/review-service.mjs";
import { entries as installEntries, adoptLegacy } from "../memory-install/adopt.mjs";

export const API_VERSION = 2;

/**
 * One memory, bound to one context (who runs it and where its state lives).
 * @param {{appId?: "standalone"|"ad", root?: string, home?: string, env?: Record<string,string|undefined>,
 *   protect?: object, excludeRoots?: string[], allowProjectInstall?: boolean}} [opts]
 */
export function createMemory(opts = {}) {
  const { appId, root, home, env, protect, excludeRoots, allowProjectInstall } = opts;
  const ctx = createContext({ appId, root, home, env, protect, excludeRoots, allowProjectInstall });
  const ctxEnv = env ?? process.env;
  // The project registry lives under this memory's root (ctx.root), not the caller's AD_ROOT.
  const keyEnv = () => ({ ...ctxEnv, AD_ROOT: ctx.root });
  const dbPath = () => path.join(ctx.root, "episodic.db");
  const run = (fn) => withContext(ctx, fn);
  let opening = null; // the open's promise: concurrent callers share one handle
  let handle = null;

  // The raw handle never leaves this module: SQL on it would skip the review gate.
  // Concurrent callers share one open (its promise); a close() while opening drops that handle.
  const openHandle = () => {
    if (!opening) {
      const p = run(() => openStore({ dbPath: dbPath(), noMigrate: false })).then(
        (x) => {
          if (opening === p) handle = x;
          else x?.close(); // closed while opening
          return x;
        },
        (err) => {
          if (opening === p) opening = null;
          throw err;
        },
      );
      opening = p;
    }
    return opening;
  };
  const store = {
    /** Open (or create) this context's store. True when open, false without a SQLite driver; never a handle. */
    async open() {
      return Boolean(await openHandle());
    },
    close() {
      // Synchronous once open (the file is released before close() returns).
      handle?.close();
      handle = null;
      opening = null;
    },
    /** { state, version } of the store file, without opening it for writing. */
    schemaVersion() {
      return run(() => schemaState(dbPath(), { env: ctxEnv })).then((s) => ({ ...s, current: SCHEMA_VERSION }));
    },
  };
  const h = async () => {
    const x = await openHandle();
    if (!x) throw new Error("memory store unavailable (no SQLite driver)");
    return x;
  };
  // An episodic-module call against this memory's own store (not the process singleton).
  const onStore = async (fn) => {
    const x = await h();
    return run(() => withDb(x, fn));
  };
  const projects = {
    keysOf: (cwd) => run(() => hookProjectKeys(path.resolve(cwd), { env: keyEnv() })),
    idOf: (cwd) => run(() => projectIdOf(path.resolve(cwd), { env: keyEnv() })),
    slugOf: (cwd) => projectSlug(path.resolve(cwd)),
    /** Where the project's capture files go (not created). Outside a hook it may register the project and adopt/move its older capture folder. */
    dataDir: (cwd) => run(() => projectDataDir(path.resolve(cwd), { env: keyEnv() })),
    /** Writes <dir>/.gitignore when missing; true when written. */
    ensureIgnore: (dir) => ensureIgnoreFile(path.resolve(dir)),
    markOwnFolder: (cwd) => run(() => markOwnFolder(path.resolve(cwd), { env: keyEnv() })),
    ownFolderIsUsers: (cwd) => run(() => ownFolderIsUsers(path.resolve(cwd), { env: keyEnv() })),
  };
  const sessions = Object.freeze({
    upsert: (row) => onStore(() => upsertSession({ ...row, projectId: row?.projectPath ? projectIdOf(path.resolve(row.projectPath), { env: keyEnv() }) : null })),
    digestInfo: (id) => onStore(() => sessionDigestInfo(id)),
    isDigested: (id) => onStore(() => isSessionDigested(id)),
    latestDigestedAt: ({ cwd = process.cwd() } = {}) => onStore(() => latestDigestedAt(projectSlug(path.resolve(cwd)))),
    settledStatuses: Object.freeze([...SETTLED_DIGEST_STATUSES]),
  });
  store.sessions = sessions;
  // Token-gated verbs refuse where the CLI refuses (an agent's shell, no terminal), before the token.
  const guarded = () => {
    const refused = reviewGuard({ env: gateEnv(ctxEnv), isTTY: testSeams.isTTY });
    if (refused) throw Object.assign(new Error(refused), { code: "REVIEW_REFUSED" });
  };
  // A learning's text without its <private> parts (what every ingestion entry point does).
  // Every text field a learning carries to the store: text, the quote (evidence_quote, or evidence on
  // older shapes) and tags.
  const unprivate = (l) => ({
    ...l,
    text: stripPrivate(String(l?.text ?? "")),
    ...(typeof l?.evidence === "string" ? { evidence: stripPrivate(l.evidence) } : {}),
    ...(typeof l?.evidence_quote === "string" ? { evidence_quote: stripPrivate(l.evidence_quote) } : {}),
    ...(Array.isArray(l?.tags) ? { tags: l.tags.map((t) => (typeof t === "string" ? stripPrivate(t) : t)).filter((t) => t !== "") } : {}),
  });
  // cwd → the project's keys, as the episodic readers take them. A read names its project
  // (cwd) or asks for global notes only (global: true); never every project's rows. Only
  // these options pass through (no status, no projectKeys), and limit is clamped.
  const READ_LIMIT = 100;
  const clamp = (n) => Math.min(READ_LIMIT, Math.max(1, Math.trunc(Number(n)) || 1));
  const withKeys = async (o = {}, pick = []) => {
    const out = {};
    for (const k of ["limit", ...pick.filter((k) => k.endsWith("Limit"))]) if (o[k] !== undefined) out[k] = clamp(o[k]);
    if (pick.includes("category") && typeof o.category === "string") out.category = o.category;
    if (pick.includes("includePending") && o.includePending === true && o.cwd) out.includePending = true;
    if (o.global === true && !o.cwd) return { ...out, scope: "global", projectKeys: ["~global"] };
    if (!o.cwd) throw new Error("a cwd, or global: true, is required");
    if (["project", "global", "any"].includes(o.scope)) out.scope = o.scope;
    return { ...out, projectKeys: await projects.keysOf(o.cwd) };
  };

  return Object.freeze({
    apiVersion: API_VERSION,
    context: ctx,
    store: Object.freeze(store),
    /** Save one note for the project at cwd (pending until reviewed). The new id, or null when it was already there. */
    async record({ text, cwd = process.cwd(), category = "correction", evidence = null, origin = "agent", provenance = "agent", sessionId = null } = {}) {
      if (typeof text !== "string" || !text.trim()) throw new Error("record: text is required");
      // The user's proven provenances are written only by the review service and the provisional writer.
      if (/^user-/.test(String(provenance))) throw new Error("record: that provenance is not writable here");
      const dir = path.resolve(cwd);
      const handle = await h();
      return run(() => writeLearning(handle, { text, evidence, category, origin, provenance, sessionId, projectSlug: projectSlug(dir), projectPath: dir, projectId: projectIdOf(dir, { env: keyEnv() }) }));
    },
    /** The notes in use for the project at cwd; with includePending, also the ones saved but not reviewed. */
    async recall({ cwd = process.cwd(), global = false, includePending = false } = {}) {
      const handle = await h();
      const keys = await projects.keysOf(cwd);
      return run(() => ({ rows: recallRows(handle, keys, { global }), pending: includePending ? pendingRows(handle, keys) : [] }));
    },
    rules: Object.freeze({
      list: async ({ projectId = null } = {}) => listRules(await h(), { projectId }),
      snapshot: () => run(() => loadGuards({ root: ctx.root })),
      pause: async (token, o = {}) => pauseRules(await h(), token, o),
      finish: async (token, o = {}) => run(async () => afterReview(await h(), token, { root: ctx.root, ...o })),
      /** Remove one rule (needs a token; refused in an agent's shell or without a terminal). True when it was there. */
      async remove(token, id, { isTTY: _t, ...o } = {}) {
        guarded();
        return removeRule(await h(), token, id, o);
      },
    }),
    review: Object.freeze({
      pending: async ({ cwd = process.cwd(), limit } = {}) => pendingRows(await h(), await projects.keysOf(cwd), { limit }),
      /** The proof accept/reject/pause need: issued only in the user's own terminal. */
      // Gates read the real terminal and process.env (gate-env.mjs); only ask/out pass through.
      token: ({ ask, out } = {}) => reviewToken({ env: gateEnv(ctxEnv), ask, out, ...testSeams }),
      accept: async (token, id, o = {}) => acceptLearning(await h(), token, id, o),
      reject: async (token, id, o = {}) => discardReviewed(await h(), token, id, o),
      /** The refusal text when accepting can't happen here (agent shell, no terminal), else null. */
      guard: () => reviewGuard({ env: gateEnv(ctxEnv), isTTY: testSeams.isTTY }),
      /** Archive one active note of the project at cwd (or a global one) and drop its memory-file line. Rows changed. */
      async archive(token, id, { cwd = process.cwd(), memoryFile } = {}) {
        guarded();
        const dir = path.resolve(cwd);
        const files = memoryFile ?? [await run(() => resolveProjectMemoryPath(dir)).catch(() => null), path.join(ctx.root, "user.md")];
        return archiveLearning(await h(), token, Number(id), projectSlug(dir), { memoryFile: files });
      },
      /** Make a user fact (ref "fact:<id>") apply in every project; asks the user to type "accept". The exit code. */
      promote: async ({ ref, io, out } = {}) =>
        run(async () => promoteFact({ ref, handle: await h(), env: gateEnv(ctxEnv), io, out, ...testSeams })),
      /** What waits for review in the project at cwd: { waiting, ownNew, ... }. */
      async counts({ cwd = process.cwd() } = {}) {
        const dir = path.resolve(cwd);
        const handle = await h();
        const slug = projectSlug(dir);
        const projectId = await projects.idOf(dir);
        // A slug another folder shares counts that folder's notes too: then the project id alone.
        const keys = slugCollides(handle, slug, dir) ? [projectId].filter(Boolean) : [slug, projectId].filter(Boolean);
        return reviewCounts(handle, { keys, projectId });
      },
      /**
       * The interactive review (ad review's body); the exit code. Skill proposals go to
       * onSkillProposal({ name, file, content }) and stay queued: this package never accepts or deletes them.
       */
      async interactive({ cwd = process.cwd(), onSkillProposal, isTTY: _t, ancestry: _a, dialog: _d, probe: _p, ...o } = {}) {
        const dir = path.resolve(cwd);
        const handle = await h();
        const keys = await projects.keysOf(dir);
        return run(() => runInteractiveReview({ ...o, ...testSeams, env: gateEnv(ctxEnv), cwd: dir, handle, keys, onSkillProposal }));
      },
    }),
    projects: Object.freeze(projects),
    skills: Object.freeze({
      recordExecution: (row) => onStore(() => recordSkillExecution(row)),
      sample: ({ skillName, total = 20 } = {}) => onStore(() => sampleSkillExecutions({ skillName, total })),
      needingEvolution: (o = {}) => onStore(() => findSkillsNeedingEvolution(o)),
    }),
    routeAdvice: Object.freeze({
      record: (event) => onStore(() => recordRouteAdvice(event)),
      correlate: (o) => onStore(() => correlateRouteInvocation(o)),
      stats: (o = {}) => onStore(() => routeAdviceStats(o)),
    }),
    /** Store-wide counts; with cwd, also what that project's reader sees. */
    async stats({ cwd = null } = {}) {
      const projectKeys = cwd ? await projects.keysOf(cwd) : null;
      return onStore(async () => ({ ...(await storeStats()), project: projectKeys ? await projectStats({ projectKeys }) : null }));
    },
    learnings: Object.freeze({
      search: async (q, o = {}) => { const opts = await withKeys(o, ["includePending"]); return onStore(() => searchLearnings(String(q ?? ""), opts)); },
      recent: async (o = {}) => { const opts = await withKeys(o, ["category"]); return onStore(() => listRecentLearnings(opts)); },
    }),
    user: Object.freeze({
      /** The user's profile; format "markdown" renders it as text. */
      async representation({ format = "json", compact = false, ...o } = {}) {
        const opts = await withKeys(o, ["factLimit", "learningLimit"]);
        const profile = await onStore(() => buildUserRepresentation(opts));
        if (format !== "markdown") return profile;
        return profile ? representationToMarkdown(profile, { compact, neutralize: neutralizeText }) : "";
      },
    }),
    ingest: Object.freeze({
      apply: (o) => run(() => applyLearnings(o)),
      /**
       * One call for a session's learnings: <private> parts stripped, classified, applied to this
       * memory's store, and the session-log line written. → { classified, applied, sessionLog }.
       */
      async run({ learnings = [], sessionId = null, cwd = process.cwd(), source = "digest", sessionSummary = "", sessionFiles = [], availableSkills = [], summary = null, dryRun = false } = {}) {
        if (!Array.isArray(learnings)) throw new Error("ingest.run: learnings must be an array");
        const dir = path.resolve(cwd);
        const clean = learnings.map(unprivate).filter((l) => l.text.trim());
        const classified = classify(clean, { availableSkills });
        // The learnings rows name their session: a session this store hasn't seen gets its row first.
        if (sessionId && !dryRun && !(await sessions.digestInfo(sessionId))) await sessions.upsert({ id: String(sessionId), projectPath: dir, startedAt: new Date().toISOString() });
        const applied = await onStore(() => applyLearnings({ classified, sessionId, sessionSummary, cwd: dir, sessionFiles, dryRun, ...(source === "buffered" ? { provenance: "buffered" } : {}) }));
        let sessionLog = null;
        if (!dryRun) {
          const entry = buildSessionLogEntry({ summary, adapter: source, sessionId, triage: { shouldDigest: true, reason: source }, extractResult: { learnings: clean, source }, applyResult: applied });
          sessionLog = await run(() => appendSessionLog({ cwd: dir, entry }));
        }
        return { classified, applied, sessionLog };
      },
      /** The injection screen: { verdict: "clean"|"suspicious", reasons }. */
      screen(text) {
        const r = screenLearning({ text: String(text ?? "") });
        if (r.verdict === "clean" && readsAsInstruction(String(text ?? ""))) return { verdict: "suspicious", reasons: ["instruction-like"] };
        return r;
      },
      sanitize: (text) => neutralizeText(String(text ?? "")),
      isGeneratedPrompt: (prompt) => isGeneratedPrompt(prompt),
      /** Is this text context a host injected (AGENTS.md, environment), not the user's words? */
      isInjectedContext: (text) => isInjectedContext(text),
    }),
    maintenance: Object.freeze({
      /** The one-time upkeep after an upgrade (note keys, journal scrub, project ids); what ran, or null without a store. */
      run: async ({ budgetMs, compact } = {}) => { const handle = await h(); return run(() => withDb(handle, () => runMemoryMaintenance({ handle, budgetMs, compact }))); },
    }),
    safety: Object.freeze({
      /** The secret/instruction check of older notes. once (default): null when it already ran. */
      async scan({ once = true } = {}) {
        const handle = await h();
        if (once && safetyScanDone(handle)) return null;
        return runSafetyScan(handle);
      },
    }),
    portability: Object.freeze({
      /** A copy of this store for projectIds (null: every project), written to dest (must not exist). */
      async exportStore({ dest, projectIds = null, slugs = [], globalMemory } = {}) {
        store.close();
        return run(() => exportStore(dbPath(), { dest, projectIds, slugs, ...(globalMemory !== undefined ? { globalMemory } : {}) }));
      },
      /**
       * Merge a copy into this store (needs a review token; refused in an agent's shell or without a
       * terminal, and for a copy from a newer schema). dryRun: what would arrive, nothing written.
       */
      async importStore({ src, token, dryRun = false, projects = {} } = {}) {
        guarded();
        if (!isReviewToken(token)) throw Object.assign(new Error("importStore: this needs a review token (in your own terminal)"), { code: "REVIEW_REFUSED" });
        return run(async () => importStore(await h(), { src, dryRun, projects }));
      },
      /** What a copy holds, read-only: { schemaVersion, current, newer, tables, problems }. */
      inspect: (file) => run(() => inspectStore(file)),
    }),
    install: Object.freeze({
      /** The classified hook and MCP entries of this package and of ad on host ("claude-code" | "codex"). */
      entries: ({ host = "claude-code" } = {}) => installEntries({ root: ctx.root, env: ctxEnv, home: home ?? ctxEnv.HOME ?? ctxEnv.USERPROFILE ?? os.homedir() }, { host }),
      /** ad's older hook entries rewritten to launcher and --ad-only entries (backup first, ledger items, idempotent). */
      // Rewriting the host's hook config is setup's kind of change: the user's own terminal only
      // (a dry run reads). adHook must be the absolute path of ad's existing bin/hook.mjs.
      adoptLegacy: async ({ hosts, dryRun = false, adHook = null, node } = {}) => {
        if (!dryRun) guarded();
        return adoptLegacy({ root: ctx.root, env: ctxEnv, home: home ?? ctxEnv.HOME ?? ctxEnv.USERPROFILE ?? os.homedir() }, { ...(hosts ? { hosts } : {}), dryRun, adHook, ...(node ? { node } : {}) });
      },
      launcherPath: () => launcherFile(ctx.root),
      /** argv for one hook event, exec form (no shell). */
      hookCommand: (event, { host = null } = {}) => [process.execPath, HOOK_PATH, String(event), ...(host ? ["--host", host] : [])],
      async guardStatus() {
        const guard = readGuard(ctx.root);
        const ok = !guard.missing && !guard.unreadable;
        return { guard, intact: ok ? await guardIntact(guard) : false };
      },
    }),
    doctor: (o = {}) => run(() => runDoctor({ root: ctx.root, home, env: ctxEnv, ...o })),
  });
}
