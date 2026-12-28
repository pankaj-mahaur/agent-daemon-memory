// The public API (docs/api.md): the only surface a host app (ad) imports. It wraps the
// package's own modules and never reimplements them; everything not named here stays private.
// Changing a name or an arity here needs an API_VERSION bump (test/api-contract.test.mjs).

import fs from "node:fs";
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
import { projectIdOf, markOwnFolder, ownFolderIsUsers, projectClause } from "../memory/projects.mjs";
import { statusSql } from "../memory/trust.mjs";
import { profileNeutralizer, safeNoteText } from "../memory/render-safe.mjs";
import { listRules, pauseRules, removeRule } from "../memory/rules-service.mjs";
import { afterReview } from "../memory/rules-finish.mjs";
import { loadGuards } from "../hooks/guards.mjs";
import { acceptLearning, discardReviewed, reviewToken, archiveLearning } from "../memory/review-service.mjs";
import { reviewGuard, runInteractiveReview, promoteFact } from "../review.mjs";
import { gateEnv, testSeams, seam, realTTY, agentShell } from "../memory/gate-env.mjs";
import { probeAncestry } from "../memory/ancestry.mjs";
import { StoreNewerError } from "../memory/sqlite.mjs";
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
import { heldNotes } from "../memory/held.mjs";
import { backfillProjectIds, unassignedCounts } from "../memory/project-db.mjs";
import { buildBrief } from "../memory/recall-brief.mjs";
import { recallMode, briefAllowed } from "../memory/recall-mode.mjs";
import { readLedger } from "../memory-install/ledger.mjs";
import { readLedger2 } from "../memory-install/ledger2.mjs";
import { PRODUCT } from "../product.mjs";

export const API_VERSION = 3;

// learnings.list statuses any host may ask for; quarantined, hidden and the rest are ad's only.
const OPEN_STATUSES = Object.freeze(["active", "pending", "provisional", "forget-requested"]);
// review.remember: a token older than this is refused (the user is asked again).
const REMEMBER_TOKEN_TTL_MS = 10 * 60 * 1000;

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
  // A list reader: `empty` without a SQLite driver (what ad's own readers returned), never a throw.
  const readStore = async (empty, fn) => {
    const x = await openHandle();
    return x ? run(() => fn(x)) : empty;
  };
  const adOnly = (verb) => {
    if (ctx.appId !== "ad") throw Object.assign(new Error(`${verb}: only for appId "ad"`), { code: "AD_ONLY" });
  };
  const LIST_LIMIT = 500;
  const listLimit = (n, d) => Math.min(LIST_LIMIT, Math.max(1, Math.trunc(Number(n ?? d)) || d));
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
    /**
     * Project-id placement, read-only (ad memory migrate's report): this project's id and the
     * rows still without one, here and store-wide. Null without a SQLite driver.
     */
    migrateReport: async ({ cwd = process.cwd() } = {}) => {
      const dir = path.resolve(cwd);
      const projectId = await projects.idOf(dir);
      const slug = projectSlug(dir);
      return readStore(null, (x) => {
        const store = unassignedCounts(x);
        const here = {};
        for (const table of Object.keys(store)) {
          try {
            const c = x.get(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id IS NULL AND project_slug = ?`, [slug]).n;
            if (c) here[table] = c;
          } catch {
            // a table without these columns
          }
        }
        let known = 0;
        try {
          known = x.get("SELECT COUNT(*) AS n FROM projects").n;
        } catch {
          known = 0;
        }
        return { projectId, slug, projects: known, unassigned: { project: here, store }, sharedSlug: slugCollides(x, slug, dir) };
      });
    },
    /** Give every row a project id where one can be told (migrate's write): your own terminal and a review token. */
    async migrate(token) {
      guarded();
      if (!isReviewToken(token)) throw Object.assign(new Error("projects.migrate: this needs a review token (in your own terminal)"), { code: "REVIEW_REFUSED" });
      const x = await h();
      return run(() => backfillProjectIds(x, { env: keyEnv() }));
    },
  };
  const sessions = Object.freeze({
    upsert: (row) => onStore(() => upsertSession({ ...row, projectId: row?.projectPath ? projectIdOf(path.resolve(row.projectPath), { env: keyEnv() }) : null })),
    digestInfo: (id) => onStore(() => sessionDigestInfo(id)),
    isDigested: (id) => onStore(() => isSessionDigested(id)),
    latestDigestedAt: ({ cwd = process.cwd() } = {}) => onStore(() => latestDigestedAt(projectSlug(path.resolve(cwd)))),
    settledStatuses: Object.freeze([...SETTLED_DIGEST_STATUSES]),
    /** Recent sessions, newest first, with their digest status; [] without a SQLite driver. */
    list: ({ cwd = null, slug = null, status = null, limit = 20 } = {}) =>
      readStore([], (x) => {
        const where = [];
        const params = [];
        const s = cwd ? projectSlug(path.resolve(cwd)) : slug;
        if (s) (where.push("project_slug = ?"), params.push(String(s)));
        if (status) (where.push("digest_status = ?"), params.push(String(status)));
        return x.all(
          `SELECT id, project_path AS projectPath, project_slug AS projectSlug, agent_type AS agentType, started_at AS startedAt,
                  ended_at AS endedAt, user_turns AS userTurns, assistant_turns AS assistantTurns, tool_calls AS toolCalls, edits,
                  digest_status AS digestStatus, digest_reason AS digestReason, digested_at AS digestedAt
             FROM sessions ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY started_at DESC, id LIMIT ?`,
          [...params, listLimit(limit, 20)],
        );
      }),
  });
  store.sessions = sessions;
  // Token-gated verbs refuse where the CLI refuses (an agent's shell, no terminal), before the token.
  const guarded = () => {
    const refused = reviewGuard({ env: gateEnv(ctxEnv), isTTY: testSeams.isTTY });
    if (refused) throw Object.assign(new Error(refused), { code: "REVIEW_REFUSED" });
  };
  // A verb that needs a review token: the terminal gate first, then the token itself.
  const tokened = (verb, token) => {
    guarded();
    if (!isReviewToken(token)) throw Object.assign(new Error(`${verb}: this needs a review token (in your own terminal)`), { code: "REVIEW_REFUSED" });
  };
  // The user's Claude Code settings file (CLAUDE_CONFIG_DIR honoured).
  const claudeSettings = async () => (await import("../memory-install/setup.mjs")).claudeSettingsFile({ env: ctxEnv, home: home ?? ctxEnv.HOME ?? ctxEnv.USERPROFILE ?? os.homedir() });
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

  // The item catalog's data, opened on the first read and kept for this memory.
  let catalogData = null;
  const catalog = async (verb, args) => {
    const [{ openCatalog }, { catalogRead }] = await Promise.all([import("../catalog/runtime/serve.mjs"), import("../catalog/runtime/api.mjs")]);
    catalogData ??= openCatalog({ env: ctxEnv });
    return run(() => catalogRead(verb, catalogData, args, { env: keyEnv() }));
  };
  const catalogInstall = async (args) => {
    const [{ openCatalog }, api] = await Promise.all([import("../catalog/runtime/serve.mjs"), import("../catalog/runtime/api.mjs")]);
    catalogData ??= openCatalog({ env: ctxEnv });
    return run(() => api.catalogInstall(catalogData, args, { env: gateEnv(keyEnv()), seams: { ...testSeams } }));
  };

  return Object.freeze({
    apiVersion: API_VERSION,
    context: ctx,
    store: Object.freeze(store),
    /** Save one note for the project at cwd (in use there at once, unreviewed). The new id, or null when it was already there. */
    async record({ text, cwd = process.cwd(), category = "correction", evidence = null, origin = "agent", provenance = "agent", sessionId = null } = {}) {
      if (typeof text !== "string" || !text.trim()) throw new Error("record: text is required");
      // The user's proven provenances are written only by the review service and the provisional writer.
      if (/^user-/.test(String(provenance))) throw new Error("record: that provenance is not writable here");
      const dir = path.resolve(cwd);
      const handle = await h();
      return run(() => writeLearning(handle, { text, evidence, category, origin, provenance, sessionId, projectSlug: projectSlug(dir), projectPath: dir, projectId: projectIdOf(dir, { env: keyEnv() }) }));
    },
    /** The notes in use for the project at cwd (unreviewed ones too: status "pending"); with includePending, also the list of the ones nobody reviewed (a note in use is then in both). */
    recall: Object.assign(async function recall({ cwd = process.cwd(), global = false, includePending = false } = {}) {
      const handle = await h();
      const keys = await projects.keysOf(cwd);
      return run(() => ({ rows: recallRows(handle, keys, { global }), pending: includePending ? pendingRows(handle, keys) : [] }));
    }, {
      /**
       * The session brief, read-only: the text and token count session start would send for the
       * project at cwd (nothing claimed, no context job started). { text, tokens, ids, notes,
       * fallback, allowed }; allowed false when recall is off there. Null without a SQLite driver.
       */
      async brief({ cwd = process.cwd(), budget } = {}) {
        const dir = path.resolve(cwd);
        const keys = await projects.keysOf(dir);
        const projectId = await projects.idOf(dir);
        return readStore(null, (x) => {
          const allowed = briefAllowed(recallMode(x, projectId));
          const b = buildBrief(x, { cwd: dir, keys, product: PRODUCT.displayName, root: ctx.root, home: home ?? ctxEnv.HOME ?? ctxEnv.USERPROFILE ?? os.homedir(), spawn: false, ...(budget ? { budget } : {}) });
          return { text: b.text, tokens: b.tokens, ids: b.ids, notes: b.notes, fallback: b.fallback, allowed };
        });
      },
    }),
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
      /**
       * The rule switch (what a tokened rule write runs after it): ad's Claude Code rules check
       * covers Read while an .env rule is in force and goes back to its resting values when none
       * is. Raising and the fail-open restore need no token; lowering (taking Read out) happens
       * only with a review token. Refused in an agent's shell or without a terminal.
       * → { changed, active, readMatcher, pendingLower, restored, why? } (plus the second host's setup lines on Windows)
       */
      async switch(token = null, { now } = {}) {
        if (token != null) tokened("rules.switch", token);
        else guarded();
        const { switchAfterRules } = await import("../memory-install/rule-switch.mjs");
        return run(() => switchAfterRules({ root: ctx.root, token, ...(now != null ? { now: Number(now) } : {}) }));
      },
    }),
    review: Object.freeze({
      pending: async ({ cwd = process.cwd(), limit } = {}) => pendingRows(await h(), await projects.keysOf(cwd), { limit }),
      /** The proof accept/reject/pause need: issued only in the user's own terminal. */
      // Gates read the real terminal and process.env (gate-env.mjs); only ask/out pass through.
      token: ({ ask, out } = {}) => reviewToken({ env: gateEnv(ctxEnv), ask, out, ...testSeams }),
      accept: async (token, id, o = {}) => acceptLearning(await h(), token, id, o),
      reject: async (token, id, o = {}) => discardReviewed(await h(), token, id, o),
      /**
       * The user's own note, active at once (ad's /remember; appId "ad" only): the CLI remember
       * path. Refused in an agent's shell or without a terminal, and without a review token.
       * Screened: a secret is refused, an instruction-like note is quarantined. -> { status, id }.
       */
      async remember(token, text, { cwd = process.cwd() } = {}) {
        adOnly("review.remember");
        guarded();
        if (!isReviewToken(token)) throw Object.assign(new Error("review.remember: this needs a review token (in your own terminal)"), { code: "REVIEW_REFUSED" });
        if (!(Date.now() - Number(token.issuedAt) <= REMEMBER_TOKEN_TTL_MS)) throw Object.assign(new Error("review.remember: the review token is too old; ask for a new one"), { code: "REVIEW_REFUSED" });
        const dir = path.resolve(cwd);
        const handle = await h();
        const projectId = await projects.idOf(dir);
        const { captureCli } = await import("../memory/capture-prompt.mjs");
        const r = await run(() => captureCli(String(text ?? ""), { handle, cwd: dir, token, projectId }));
        return { status: r.status, id: r.id ?? null, ...(r.flags?.length ? { flags: r.flags } : {}) };
      },
      /** The refusal text when accepting can't happen here (agent shell, no terminal), else null. */
      guard: () => reviewGuard({ env: gateEnv(ctxEnv), isTTY: testSeams.isTTY }),
      /** Archive one active note of the project at cwd (or a global one) and drop its memory-file line. Rows changed. */
      async archive(token, id, { cwd = process.cwd(), memoryFile } = {}) {
        guarded();
        const dir = path.resolve(cwd);
        const own = [await run(() => resolveProjectMemoryPath(dir)).catch(() => null), path.join(ctx.root, "user.md")];
        // A caller-supplied memoryFile counts only when it is the project's memory file or user.md (any other is left alone); the checked writer judges those again.
        const asked = memoryFile == null ? null : [].concat(memoryFile).filter((f) => f != null).map((f) => path.resolve(String(f)));
        const ownSet = own.filter(Boolean).map((f) => path.resolve(f));
        const files = asked ? asked.filter((f) => ownSet.includes(f)) : own;
        return archiveLearning(await h(), token, Number(id), projectSlug(dir), { memoryFile: files, cwd: dir });
      },
      /** Make a user fact (ref "fact:<id>") apply in every project; asks the user to type "accept". The exit code. */
      promote: async ({ ref, io, out } = {}) =>
        run(async () => promoteFact({ ref, handle: await h(), env: gateEnv(ctxEnv), io, out, ...testSeams })),
      /**
       * Notes held back from sessions (pending or quarantined) of one project (cwd, or slug), read-only:
       * [{ ref, kind, id, project, status, why, at, preview }] (previews neutralized, secrets redacted).
       * [] without a SQLite driver.
       */
      async held({ cwd = null, slug = null, limit = 100 } = {}) {
        if (Boolean(cwd) === Boolean(slug)) throw new Error("review.held: exactly one of cwd or slug");
        // Any slug (another project's notes): ad only. The cwd form is the caller's own project.
        if (slug) adOnly("review.held (slug)");
        const keys = cwd ? await projects.keysOf(cwd) : [String(slug)];
        return readStore([], (x) => heldNotes(x, keys).slice(0, listLimit(limit, 100)));
      },
      /** How many notes review.held would list (no limit). 0 without a SQLite driver. */
      async heldCount({ cwd = null, slug = null } = {}) {
        if (Boolean(cwd) === Boolean(slug)) throw new Error("review.heldCount: exactly one of cwd or slug");
        // Any slug (another project's notes): ad only. The cwd form is the caller's own project.
        if (slug) adOnly("review.heldCount (slug)");
        const keys = cwd ? await projects.keysOf(cwd) : [String(slug)];
        return readStore(0, (x) => heldNotes(x, keys).length);
      },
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
       * onSkillProposal({ name, file, content }). Its answer may decide one inline: { decision:
       * "accept"|"reject"|"skip", note?, apply?({ decision, token }) }; the host must ask the user per
       * proposal, and the package asks again (the decision typed), then the review token. The file
       * leaves the queue first, then apply runs (a failing apply puts it back). Anything else, a
       * throw, an answer not typed or a refused token leaves it queued.
       */
      // offerSafety: after the rule step, the starter safety policy is offered once (the package's
      // own offer, with this run's token). afterRules({ out, ask }): the host's own step after it;
      // it gets no token and no store handle. A raw afterRuleStep is never passed through.
      async interactive({ cwd = process.cwd(), onSkillProposal, offerSafety = false, afterRules = null, isTTY: _t, ancestry: _a, dialog: _d, probe: _p, afterRuleStep: _r, ...o } = {}) {
        const dir = path.resolve(cwd);
        const handle = await h();
        const keys = await projects.keysOf(dir);
        const env = gateEnv(ctxEnv);
        let afterRuleStep;
        if (offerSafety === true || typeof afterRules === "function") {
          const offer = offerSafety === true
            ? (await import("../memory/safety-offer.mjs")).reviewOffer({ env, isTTY: seam(testSeams.isTTY, realTTY), root: ctx.root, ...(ctx.appId === "ad" ? { cmdName: "ad", command: (v) => `ad ${v}` } : {}) })
            : null;
          afterRuleStep = async (step) => {
            if (offer) await offer(step);
            if (typeof afterRules === "function") await afterRules({ out: step.out, ask: (q) => step.input.line(q) });
          };
        }
        return run(() => runInteractiveReview({ ...o, ...testSeams, env, cwd: dir, handle, keys, onSkillProposal, ...(afterRuleStep ? { afterRuleStep } : {}) }));
      },
      /**
       * Is this the user's own terminal (the check ad init makes before it writes hook entries)?
       * Read-only, mints nothing. → { ok: true, verdict } or { ok: false, why } (why: "AD_TOOL_SHELL",
       * "no terminal" or "<agent> runs it").
       */
      terminalProof() {
        if (agentShell(ctxEnv)) return { ok: false, why: "AD_TOOL_SHELL" };
        if (!seam(testSeams.isTTY, realTTY)()) return { ok: false, why: "no terminal" };
        const v = seam(testSeams.ancestry, probeAncestry)() ?? { verdict: "unknown" };
        return v.verdict === "agent" ? { ok: false, why: `${v.agent ?? "an agent"} runs it` } : { ok: true, verdict: v.verdict };
      },
    }),
    projects: Object.freeze(projects),
    skills: Object.freeze({
      recordExecution: (row) => onStore(() => recordSkillExecution(row)),
      sample: ({ skillName, total = 20 } = {}) => onStore(() => sampleSkillExecutions({ skillName, total })),
      needingEvolution: (o = {}) => onStore(() => findSkillsNeedingEvolution(o)),
      /** Failed skill runs (succeeded = 0) of the last `days`, newest first; [] without a SQLite driver. */
      failures: ({ skillName = null, days = 30, limit = 50 } = {}) =>
        readStore([], (x) =>
          x.all(
            `SELECT id, session_id AS sessionId, skill_name AS skillName, skill_version AS skillVersion, trigger_text AS triggerText,
                    failure_reason AS failureReason, outcome_source AS outcomeSource, created_at AS createdAt, completed_at AS completedAt
               FROM skill_executions
              WHERE succeeded = 0 AND julianday(created_at) >= julianday('now') - ? ${skillName ? "AND skill_name = ?" : ""}
              ORDER BY created_at DESC, id DESC LIMIT ?`,
            [Math.max(0, Number(days) || 0), ...(skillName ? [String(skillName)] : []), listLimit(limit, 50)],
          ),
        ),
    }),
    proposals: Object.freeze({
      /** Rows of the proposals table, newest first; [] without a SQLite driver. */
      list: ({ status = null, kind = null, limit = 50 } = {}) =>
        readStore([], (x) =>
          x.all(
            `SELECT id, kind, title, description, diff, source_session AS sourceSession, source_run_id AS sourceRunId, status,
                    created_at AS createdAt, resolved_at AS resolvedAt, resolution_note AS resolutionNote
               FROM proposals WHERE 1 ${status ? "AND status = ?" : ""} ${kind ? "AND kind = ?" : ""} ORDER BY id DESC LIMIT ?`,
            [...(status ? [String(status)] : []), ...(kind ? [String(kind)] : []), listLimit(limit, 50)],
          ),
        ),
      /**
       * Record the user's decision on one queued proposal (ad's own review, appId "ad" only):
       * status "accepted" or "rejected", resolvedAt now. Needs a review token; refused in an
       * agent's shell and without a terminal. True when a queued row changed.
       */
      async resolve(token, id, { status, note = null } = {}) {
        adOnly("proposals.resolve");
        guarded();
        if (!isReviewToken(token)) throw Object.assign(new Error("proposals.resolve: this needs a review token (in your own terminal)"), { code: "REVIEW_REFUSED" });
        if (!["accepted", "rejected"].includes(status)) throw new Error('proposals.resolve: status must be "accepted" or "rejected"');
        return readStore(false, (x) =>
          x.run(
            "UPDATE proposals SET status = ?, resolved_at = CURRENT_TIMESTAMP, resolution_note = ? WHERE id = ? AND status = 'queued'",
            [status, note == null ? null : String(note).slice(0, 2000), Math.trunc(Number(id))],
          ).changes > 0,
        );
      },
      /**
       * Record one of ad's proposals (appId "ad" only). A resolved status gets resolvedAt (default now).
       * The new id, or null without a SQLite driver.
       */
      async record({ kind, title, description = null, diff = null, sourceSession = null, sourceRunId = null, status = "queued" } = {}) {
        adOnly("proposals.record");
        if (typeof kind !== "string" || !kind.trim() || kind.length > 64) throw new Error("proposals.record: kind is required");
        if (typeof title !== "string" || !title.trim()) throw new Error("proposals.record: title is required");
        // A proposal is resolved only by its review, never through this API.
        if (status !== "queued") throw new Error("proposals.record: only status \"queued\" can be recorded here");
        return readStore(null, (x) =>
          Number(
            x.run(
              "INSERT INTO proposals (kind, title, description, diff, source_session, source_run_id, status) VALUES (?, ?, ?, ?, ?, ?, 'queued')",
              [kind, title, description, diff, sourceSession, sourceRunId],
            ).lastInsertRowid,
          ),
        );
      },
    }),
    routeAdvice: Object.freeze({
      record: (event) => onStore(() => recordRouteAdvice(event)),
      correlate: (o) => onStore(() => correlateRouteInvocation(o)),
      stats: (o = {}) => onStore(() => routeAdviceStats(o)),
      /**
       * Sessions whose advice was followed (the invoked skill was the recommended one) in the last
       * `days`, newest first: [{ sessionId, skill, at }]. [] without a SQLite driver.
       */
      followedSessions: ({ days = 30, limit = 200 } = {}) =>
        readStore([], (x) =>
          x.all(
            `SELECT session_id AS sessionId, recommended_capability AS skill, MAX(created_at) AS at
               FROM skill_route_events
              WHERE recommended_capability IS NOT NULL AND invoked_skill = recommended_capability
                AND created_at >= datetime('now', ?)
              GROUP BY session_id, recommended_capability ORDER BY at DESC LIMIT ?`,
            [`-${Math.max(1, Math.trunc(Number(days)) || 30)} days`, listLimit(limit, 200)],
          ),
        ),
    }),
    /** Store-wide counts; with cwd, also what that project's reader sees. */
    async stats({ cwd = null } = {}) {
      const projectKeys = cwd ? await projects.keysOf(cwd) : null;
      return onStore(async () => ({ ...(await storeStats()), project: projectKeys ? await projectStats({ projectKeys }) : null }));
    },
    learnings: Object.freeze({
      /**
       * Notes of one project (cwd: its slug and id; slug: that slug only) or global ones (global: true),
       * newest first. Quarantined notes only when status names them. [] without a SQLite driver.
       */
      async list({ cwd = null, slug = null, global = false, all = false, status = null, category = null, origin = null, excludeQuarantinedPending = false, since = null, limit = 50, offset = 0 } = {}) {
        const some = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
        if ([some(cwd), some(slug), global === true, all === true].filter(Boolean).length !== 1) throw new Error("learnings.list: exactly one of cwd, slug, global: true or all: true");
        // Every project's notes: ad's viewer only, the text rendered as an agent would see it.
        if (all === true) adOnly("learnings.list (all: true)");
        const raw = ctx.appId === "ad" && all !== true;
        if (status != null && !raw && [].concat(status).some((x) => !OPEN_STATUSES.includes(String(x)))) adOnly("learnings.list (that status)");
        // cwd and slug may name several projects (a list): their rows together.
        const keys = some(cwd) ? [...new Set((await Promise.all([].concat(cwd).map((d) => projects.keysOf(d)))).flat())] : null;
        const sinceRef = since && typeof since === "object" ? (since.sessionId != null ? ["session_id", String(since.sessionId)] : since.captureRef != null ? ["capture_ref", String(since.captureRef)] : null) : null;
        if (since != null && !sinceRef) throw new Error("learnings.list: since needs { sessionId } or { captureRef }");
        return readStore([], (x) => {
          const where = [];
          const params = [];
          if (keys) {
            const c = projectClause("", keys);
            where.push(c.sql), params.push(...c.params);
          } else if (some(slug)) {
            const sl = [].concat(slug).map(String);
            where.push(`project_slug IN (${sl.map(() => "?").join(",")})`), params.push(...sl);
          }
          else if (all !== true) where.push("project_slug IS NULL");
          const st = status == null ? ["active", "pending"] : [].concat(status).map(String);
          where.push(`${statusSql()} IN (${st.map(() => "?").join(",")})`), params.push(...st);
          if (category) (where.push("category = ?"), params.push(String(category)));
          if (origin) (where.push("origin = ?"), params.push(String(origin)));
          // ad's review list: a pending note the injection screen parked (applied_to quarantined…) left out.
          if (excludeQuarantinedPending === true) where.push(`NOT (${statusSql()} = 'pending' AND COALESCE(applied_to, '') LIKE 'quarantined%')`);
          // The notes one session (or one capture) learned.
          if (sinceRef) (where.push(`${sinceRef[0]} = ?`), params.push(sinceRef[1]));
          const rows = x.all(
            `SELECT id, project_slug AS projectSlug, project_id AS projectId, category, text, evidence, confidence, ${statusSql()} AS status,
                    origin, provenance, tags, created_at AS createdAt, derivation, observed_count AS observedCount,
                    retrieval_count AS retrievalCount, session_id AS sessionId, capture_ref AS captureRef
               FROM learnings WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ? OFFSET ?`,
            [...params, listLimit(limit, 50), Math.max(0, Math.trunc(Number(offset)) || 0)],
          );
          return rows.map((r) => {
            let tags = [];
            try {
              tags = r.tags ? JSON.parse(r.tags) : [];
            } catch {
              tags = [];
            }
            tags = Array.isArray(tags) ? tags : [];
            // Raw text only for ad; any other host gets what an agent would be shown.
            if (raw) return { ...r, tags };
            return { ...r, text: safeNoteText(String(r.text ?? ""), { origin: r.origin ?? null }), evidence: r.evidence == null ? null : safeNoteText(String(r.evidence), { origin: r.origin ?? null }), tags };
          });
        });
      },
      /**
       * Forget one note (ad's /memory forget): archived, not deleted, and its memory-file lines go
       * (as review.archive). A rule the note owned stays unless removeRule is true; then the user
       * confirms its removal with the typed code (asked in this terminal), as the CLI does. Needs a
       * review token; refused in an agent's shell or without a terminal.
       * → { archived, rulesRemoved, rulesKept, notes }
       */
      async forget(token, id, { cwd = process.cwd(), removeRule = false, memoryFile } = {}) {
        tokened("learnings.forget", token);
        const dir = path.resolve(cwd);
        const handle = await h();
        const own = [await run(() => resolveProjectMemoryPath(dir)).catch(() => null), path.join(ctx.root, "user.md")];
        const ownSet = own.filter(Boolean).map((f) => path.resolve(f));
        const asked = memoryFile == null ? null : [].concat(memoryFile).filter((f) => f != null).map((f) => path.resolve(String(f)));
        if (asked && asked.some((f) => !ownSet.includes(f))) throw new Error("learnings.forget: memoryFile may name only the project's memory file or user.md");
        const files = asked ?? own;
        const R = await import("../memory/rule-removal.mjs");
        return run(async () => {
          const before = R.ruleOwners(handle);
          const archived = archiveLearning(handle, token, Number(id), projectSlug(dir), { memoryFile: files }) > 0;
          const owned = archived ? R.rulesLeftBy(handle, before, [Number(id)]).map((r) => r.id) : [];
          const notes = [];
          const no = async () => ({ ok: false, text: "not asked" });
          const removed = await R.settleRun({
            handle, token, before, changed: archived ? [Number(id)] : [], out: (l) => notes.push(String(l)), root: ctx.root,
            cmdName: ctx.appId === "ad" ? "ad" : null, ...(ctx.appId === "ad" ? { command: (v) => `ad ${v}` } : {}),
            ...(removeRule === true ? (typeof testSeams.confirm === "function" ? { confirm: seam(testSeams.confirm, undefined) } : {}) : { confirm: no }),
          });
          return { archived, rulesRemoved: removed, rulesKept: owned.filter((r) => !removed.includes(r)), notes: removeRule === true ? notes : notes.filter((l) => !/stays? \(not asked\)/.test(l)) };
        });
      },
      search: async (q, o = {}) => { const opts = await withKeys(o, ["includePending"]); return onStore(() => searchLearnings(String(q ?? ""), opts)); },
      recent: async (o = {}) => { const opts = await withKeys(o, ["category"]); return onStore(() => listRecentLearnings(opts)); },
    }),
    user: Object.freeze({
      /** The user's profile; format "markdown" renders it as text. */
      // scope "global" with cwd: global notes as that project sees them (session-start's profile);
      // without cwd it is global: true. safeText: render with safeNoteText (instruction-like notes
      // withheld, as session-start does) instead of neutralizeText. Null ("") without a SQLite driver.
      async representation({ format = "json", compact = false, safeText = false, ...o } = {}) {
        const opts = await withKeys(o.scope === "global" && !o.cwd ? { ...o, global: true } : o, ["factLimit", "learningLimit"]);
        const profile = await readStore(null, (x) => withDb(x, () => buildUserRepresentation(opts)));
        if (format !== "markdown") return profile;
        return profile ? representationToMarkdown(profile, { compact, neutralize: safeText === true ? profileNeutralizer(profile) : neutralizeText }) : "";
      },
    }),
    ingest: Object.freeze({
      apply: (o) => run(() => applyLearnings(o)),
      /**
       * One call for a session's learnings: <private> parts stripped, classified, applied to this
       * memory's store, and the session-log line written. → { classified, applied, sessionLog }.
       */
      async run({ learnings = [], sessionId = null, cwd = process.cwd(), source = "digest", sessionSummary = "", sessionFiles = [], availableSkills = [], summary = null, dryRun = false, logReason = null } = {}) {
        if (!Array.isArray(learnings)) throw new Error("ingest.run: learnings must be an array");
        const dir = path.resolve(cwd);
        const clean = learnings.map(unprivate).filter((l) => l.text.trim());
        const classified = classify(clean, { availableSkills });
        // The learnings rows name their session: a session this store hasn't seen gets its row first.
        if (sessionId && !dryRun && !(await sessions.digestInfo(sessionId))) await sessions.upsert({ id: String(sessionId), projectPath: dir, startedAt: new Date().toISOString() });
        const applied = await onStore(() => applyLearnings({ classified, sessionId, sessionSummary, cwd: dir, sessionFiles, dryRun, ...(source === "buffered" ? { provenance: "buffered" } : {}) }));
        let sessionLog = null;
        if (!dryRun) {
          const entry = buildSessionLogEntry({ summary, adapter: source, sessionId, triage: { shouldDigest: true, reason: logReason != null && String(logReason).trim() ? String(logReason).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, 200) : source }, extractResult: { learnings: clean, source }, applyResult: applied });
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
      // `to` is another name for dest. A store from a newer version is never read (AD_STORE_NEWER).
      async exportStore({ dest, to, projectIds = null, slugs = [], globalMemory } = {}) {
        const s = await store.schemaVersion();
        if (s.state === "newer") throw new StoreNewerError(dbPath(), s.version);
        store.close();
        return run(() => exportStore(dbPath(), { dest: dest ?? to, projectIds, slugs, ...(globalMemory !== undefined ? { globalMemory } : {}) }));
      },
      /**
       * Merge a copy into this store (needs a review token; refused in an agent's shell or without a
       * terminal, and for a copy from a newer schema). dryRun: what would arrive, nothing written.
       * Also importStore(token, { from | src, dryRun, projects }).
       */
      async importStore(a = {}, b = {}) {
        const { src, from, token, dryRun = false, projects = {} } = isReviewToken(a) ? { ...b, token: a } : a ?? {};
        tokened("importStore", token);
        return run(async () => importStore(await h(), { src: src ?? from, dryRun, projects }));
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
      /**
       * ad init replaced the launcher's Claude Code entries in `file` (default: the user's
       * settings.json, CLAUDE_CONFIG_DIR honoured) with its own dispatcher routes: their ledger items
       * are dropped, so memory uninstall leaves those entries to ad. handlers: [{ hostEvent, event,
       * script }]. Under the ledger lock; the user's own terminal only. → items dropped
       */
      async adoptLauncher(handlers, { file, cwd = null } = {}) {
        guarded();
        if (!Array.isArray(handlers) || handlers.some((x) => !x || typeof x.hostEvent !== "string" || typeof x.event !== "string" || typeof x.script !== "string" || !path.isAbsolute(x.script)))
          throw new Error("install.adoptLauncher: handlers must be [{ hostEvent, event, script }] with an absolute script");
        // Only the user's settings.json, or the project's .claude/settings(.local).json under cwd.
        const user = await claudeSettings();
        const allowed = [user, ...(cwd ? ["settings.json", "settings.local.json"].map((f) => path.join(path.resolve(cwd), ".claude", f)) : [])].map((f) => path.resolve(f));
        const target = path.resolve(String(file ?? user));
        if (!allowed.includes(target)) throw new Error("install.adoptLauncher: file must be the user's Claude Code settings.json or a project settings file under cwd");
        const S = await import("../memory-install/setup.mjs");
        const { adoptLauncherHooks } = await import("../memory-install/ledger2.mjs");
        return S.withLedgerLock({ root: ctx.root }, () => {
          // A handler's items go only when the file shows ad took the entry over: the launcher
          // entry for that script is gone from the host event, or ad's dispatcher serves it there.
          let hooks = {};
          try {
            const p = S.parseSettings(fs.readFileSync(target, "utf8"));
            if (p.ok && p.root?.hooks && typeof p.root.hooks === "object") hooks = p.root.hooks;
          } catch {
            hooks = {};
          }
          const takenOver = ({ hostEvent, event, script }) => {
            const entries = (Array.isArray(hooks[hostEvent]) ? hooks[hostEvent] : []).flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks : [])).map((x) => JSON.stringify(x));
            const launcher = entries.some((t) => t.includes(JSON.stringify(script).slice(1, -1)));
            const dispatcher = entries.some((t) => /hook\.mjs/.test(t) && t.includes(event) && !t.includes(JSON.stringify(script).slice(1, -1)));
            return !launcher || dispatcher;
          };
          const list = handlers.map(({ hostEvent, event, script }) => ({ hostEvent, event, script })).filter(takenOver);
          return list.length ? adoptLauncherHooks(ctx.root, { file: target, handlers: list }) : 0;
        });
      },
      /**
       * Put a 3.2.0-raised rules check back to fail-open (the onFailure and timeout before the raise,
       * from the ledger); never raises, needs no token. The user's own terminal only. Nothing to do
       * (no such ledger item): { restored: false, changed: false }. → the switch's result
       */
      async restoreFailOpen() {
        guarded();
        const raised = readLedger2(ctx.root).items.some((i) => i.host === "claude-code" && i.locator?.event === "tool.before" && i.orig?.had && ("onFailure" in i.orig.had || "timeout" in i.orig.had));
        if (!raised) return { restored: false, changed: false };
        const { applyRuleSwitch } = await import("../memory-install/rule-switch.mjs");
        return run(() => applyRuleSwitch({ ctx: { root: ctx.root, lockWaitMs: 2000 } }));
      },
      launcherPath: () => launcherFile(ctx.root),
      /** What setup installed, read-only: { v1, items } from the ledger files under root. */
      ledger: () => ({ v1: readLedger(ctx.root), items: readLedger2(ctx.root).items }),
      /** argv for one hook event, exec form (no shell). */
      hookCommand: (event, { host = null } = {}) => [process.execPath, HOOK_PATH, String(event), ...(host ? ["--host", host] : [])],
      async guardStatus() {
        const guard = readGuard(ctx.root);
        const ok = !guard.missing && !guard.unreadable;
        return { guard, intact: ok ? await guardIntact(guard) : false };
      },
    }),
    doctor: (o = {}) => run(() => runDoctor({ root: ctx.root, home, env: ctxEnv, ...o })),
    // The catalog (docs/catalog.md): reviewed items only, nothing run. `install` is the one write.
    catalog: Object.freeze({
      detect: (o = {}) => catalog("detect", o),
      recommend: (o = {}) => catalog("recommend", o),
      bundles: () => catalog("bundles", {}),
      search: (o = {}) => catalog("search", o),
      list: (o = {}) => catalog("list", o),
      plan: (o = {}) => catalog("plan", o),
      status: (o = {}) => catalog("status", o),
      install: (o = {}) => catalogInstall(o),
    }),
  });
}
