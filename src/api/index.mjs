// The public API (docs/api.md): the only surface a host app (ad) imports. It wraps the
// package's own modules and never reimplements them; everything not named here stays private.
// Changing a name or an arity here needs an API_VERSION bump (test/api-contract.test.mjs).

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
import { listRules, pauseRules } from "../memory/rules-service.mjs";
import { afterReview } from "../memory/rules-finish.mjs";
import { loadGuards } from "../hooks/guards.mjs";
import { acceptLearning, discardReviewed, reviewToken } from "../memory/review-service.mjs";
import { reviewGuard } from "../review.mjs";
import { gateEnv } from "../memory/gate-env.mjs";
import { applyLearnings } from "../digest/apply.mjs";
import { neutralizeText } from "../digest/sanitize.mjs";
import { isGeneratedPrompt } from "../hooks/generated-prompts.mjs";
import { launcherFile, readGuard, guardIntact } from "../memory/launch/dists.mjs";
import { HOOK_PATH } from "../hooks/routes.mjs";
import { doctor as runDoctor } from "../memory-install/doctor.mjs";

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
    }),
    review: Object.freeze({
      pending: async ({ cwd = process.cwd(), limit } = {}) => pendingRows(await h(), await projects.keysOf(cwd), { limit }),
      /** The proof accept/reject/pause need: issued only in the user's own terminal. */
      // Gates read the real terminal and process.env (gate-env.mjs); only ask/out pass through.
      token: ({ ask, out } = {}) => reviewToken({ env: gateEnv(ctxEnv), ask, out }),
      accept: async (token, id, o = {}) => acceptLearning(await h(), token, id, o),
      reject: async (token, id, o = {}) => discardReviewed(await h(), token, id, o),
      /** The refusal text when accepting can't happen here (agent shell, no terminal), else null. */
      guard: () => reviewGuard({ env: gateEnv(ctxEnv) }),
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
      sanitize: (text) => neutralizeText(String(text ?? "")),
      isGeneratedPrompt: (prompt) => isGeneratedPrompt(prompt),
    }),
    install: Object.freeze({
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
