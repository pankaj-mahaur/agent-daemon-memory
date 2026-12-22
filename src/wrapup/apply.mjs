// The apply engines (13 §7.1, §9.2, W5): the ONLY code that turns a wrap-up proposal into
// a change on disk or in the store. Every entry point starts with must(token): a review
// token, issued only in the user's own terminal (memory/review-service.mjs reviewToken). The
// MCP tools, the hooks, the submit step and the drafter never import this module (a guard
// test holds them to it), and no environment variable stands in for the token.
//
// Per kind:
//   skill-new      SKILL.md in the project's .claude/skills or the user's skills folder, as chosen
//   skill-update   the named edits applied to that skill's SKILL.md (skill-lesson: one appended bullet)
//   doc-update     the named edits applied to an existing doc of the project
//   doc-new        a new file under an existing docs folder
//   learning       a note in the store, accepted, and in the project's memory file
//   handoff        a handoff file in the project's data folder
//   test-gap       one line appended to the project's test-gaps list (never test code)
//   skill-retire   the skill's folder moved to an archive under the ad root (undo moves it back); never deleted
//   rule-suggest   one rule line in CLAUDE.md and/or AGENTS.md, outside ad's managed blocks (instr.mjs)
//   memory-file    a line in the project's memory file (the digest's own format and dedup)
//   recurring-mistake  a note in the store naming the mistake and how often it came back
//   memory-stale   a note marked stale in the store: no longer served (a note with a rule is left alone)
//   backlog-item   one line in the backlog file the user chose for this project (opt-in)
//   eval-case      evals/<name>.draft.json, data, in an evals folder that exists already
//   setup-hint     never applied: text for the user to act on by hand
//
// Before anything is written, the record is checked as if it came from outside: its signature
// (made by this install's submit or review), its shape, its screen (injection, a bare carriage
// return, a skill's added powers), its exclusions, and the diff the user saw, recomputed from the
// body and edits and the file as it is now. A file the user edited since the proposal (its sha256
// isn't the base) is never merged: the proposal becomes outdated. The hash is checked again just
// before the rename, and a per-proposal lock keeps two reviews from applying one proposal twice.
// Every applied change keeps a signed reverse record; undo restores it unless the file changed
// since, and re-checks every path against the allowed folders. Nothing is staged, committed or pushed.

import fs from "node:fs";
import path from "node:path";
import { isReviewToken } from "../memory/review-service.mjs";
import { projectDataDir } from "../memory/project-dir.mjs";
import { KINDS, SKILL_NAME, refusedPath, bindKind, slotOf, augmentsFor, frozenCopy } from "./kinds.mjs";
import { INSTRUCTION_FILES, insertRule, openContext, planRetire, planRule, removeRule, ruleLine } from "./instr.mjs";
import { archiveRoot, backlogLine, evalText, memoryTarget, resolveBacklog, resolveEval, resolveRetire, skillTree } from "./places.mjs";
import { notesById } from "./notes.mjs";
import { planMemoryAppend } from "../digest/proposals.mjs";
import { appendMemoryFile, MemoryFileRefused, replaceMemoryFile } from "../memory/memory-file.mjs";
import { validateProposal } from "./schema.mjs";
import { applyEdits, withinDiffCap } from "./diff.mjs";
import { parseSkill, skillsDir, userSkillsDir } from "./skills.mjs";
import { resolveDocTarget } from "./docs.mjs";
import { getProposal, updateProposal, recordRejected, proposalScope, undoFile } from "./store.mjs";
import { recordAccepted } from "./state.mjs";
import { contentFlags } from "./screen.mjs";
import { verifyRecord, isLegacyRecord, signJson, verifyJson } from "./sign.mjs";
import { expectedDiff, currentBase, skillFiles } from "./targets.mjs";
import { excluded, readConfig, backlogFor } from "./config.mjs";
import { inside, readExact, readJson, realOrResolved, sha256, sub, writeJson } from "./util.mjs";

class Refused extends Error {
  constructor(message, code = "REVIEW_REFUSED") {
    super(message);
    this.code = code;
  }
}

/** The gate: no review token, no apply. */
function must(token) {
  if (!isReviewToken(token)) throw new Refused("wrap-up apply: this needs a review token (the review command, in your own terminal)");
}

const lockFile = (cwd, id) => path.join(sub(cwd, "locks"), `${String(id).replace(/[^A-Za-z0-9._-]/g, "_")}.lock`);
// Text only when the file is valid UTF-8 that writes back byte for byte; null when it is missing or not (see lossy()).
const readText = (f) => readExact(f).text ?? null;
/** A file that is there but isn't text we could write back unchanged: it is left alone. */
const lossy = (f) => readExact(f).lossy === true;
const LOSSY_WHY = "that file isn't valid UTF-8 text, so it is left alone (writing it back would change other bytes)";

/** The folders that don't exist yet on the way to a file, deepest first: what an undo may remove again. */
function newDirs(file) {
  const out = [];
  let d = path.dirname(path.resolve(file));
  while (!fs.existsSync(d) && d !== path.dirname(d)) {
    out.push(d);
    d = path.dirname(d);
  }
  return out;
}

/**
 * Write inside an allowed root only: where the target really is (symlinks resolved, a folder not made
 * yet counted by its nearest real ancestor) must be inside the root's real place, and the target
 * itself is no link. `expectSha`: the file must still have this sha256 just before the rename.
 */
function writeInside(root, abs, text, { create = false, expectSha } = {}) {
  const realRoot = realOrResolved(root);
  const target = path.resolve(abs);
  if (!inside(realRoot, realOrResolved(target))) throw new Refused("outside the allowed folder", "OUTSIDE");
  let st = null;
  try {
    st = fs.lstatSync(target);
  } catch {
    // new file
  }
  if (st?.isSymbolicLink()) throw new Refused("the target is a link", "OUTSIDE");
  if (create && st) throw new Refused("the file already exists", "EXISTS");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (create) {
    fs.writeFileSync(target, text, { flag: "wx", mode: 0o644 });
    return;
  }
  const tmp = `${target}.${process.pid}.${Date.now().toString(36)}.tmp`;
  fs.writeFileSync(tmp, text, { mode: st ? st.mode & 0o777 : 0o644 });
  if (expectSha !== undefined) {
    const now = readText(target);
    if (now === null || sha256(now) !== expectSha) {
      fs.rmSync(tmp, { force: true });
      throw new Refused("the file changed while it was being applied", "CHANGED");
    }
  }
  fs.renameSync(tmp, target);
}

function recordUndo(cwd, p, ops, now) {
  const rec = { id: p.id, kind: p.kind, title: p.title, session: p.session, at: now, ops };
  // The kind is signed too: an undo record's paths are judged by its kind (a rule's may restore CLAUDE.md, a memory note's the memory file).
  writeJson(undoFile(cwd, p.id), { ...rec, sig: signJson({ id: rec.id, kind: rec.kind, ops }) });
}

/** The text without one exact line (and its line break); null when the line isn't there exactly once. */
function removeLineOnce(text, line) {
  const parts = String(text).split(/(?<=\n)/);
  const hits = parts.map((l, i) => (l.replace(/\r?\n$/, "") === line ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) return null;
  parts.splice(hits[0], 1);
  return parts.join("");
}

/** Move a folder: a rename, or (another file system) a copy checked by its tree hash, then the old one removed. */
function moveDir(from, to) {
  try {
    fs.renameSync(from, to);
    return;
  } catch (e) {
    if (e.code !== "EXDEV") throw e;
  }
  const want = skillTree(from);
  fs.cpSync(from, to, { recursive: true, errorOnExist: true, verbatimSymlinks: true });
  const got = skillTree(to);
  if (!want.ok || !got.ok || want.tree !== got.tree) {
    fs.rmSync(to, { recursive: true, force: true });
    throw new Refused("the copy didn't match the folder it was made from");
  }
  // The original leaves in one step (a rename aside, on its own file system), so it is never half-deleted: either it is still
  // whole where it was, or it is gone and the archive holds all of it. What is left aside is then removed; a failure there only
  // leaves a stray folder with the retired name.
  const aside = `${from}.retiring-${process.pid}-${Date.now().toString(36)}`;
  try {
    fs.renameSync(from, aside);
  } catch (e) {
    fs.rmSync(to, { recursive: true, force: true });
    throw e;
  }
  try {
    fs.rmSync(aside, { recursive: true, force: true });
  } catch {
    // the skill is retired (the archive is whole); the stray folder can be deleted by hand
  }
}

const skillFile = (scope, name, cwd, env) => path.join(skillsDir(scope, cwd, env), name, "SKILL.md");

/** A project's skills folder must really be inside the project (a `.claude` link out would carry the write away). */
const skillsInside = (scope, cwd, env) => scope !== "project" || inside(realOrResolved(cwd), realOrResolved(skillsDir("project", cwd, env)));

/**
 * Take a lock; one whose file is older than a minute is stale and taken over. A lock held through a long apply (a slow disk, a big skill folder
 * moved across file systems) is not stale: its file's time is refreshed every `beat` ms while it is held, so a second review cannot take it
 * over from under the first. → release function or null.
 */
export function lock(cwd, id, { beat = 20_000 } = {}) {
  const f = lockFile(cwd, id);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  for (let i = 0; i < 2; i++) {
    try {
      const fd = fs.openSync(f, "wx");
      fs.closeSync(fd);
      const timer = setInterval(() => {
        try {
          const t = new Date();
          fs.utimesSync(f, t, t);
        } catch {
          // the lock file is gone: nothing to keep fresh
        }
      }, beat);
      timer.unref?.();
      return () => {
        clearInterval(timer);
        fs.rmSync(f, { force: true });
      };
    } catch (e) {
      if (e.code !== "EEXIST") return null;
      try {
        if (Date.now() - fs.statSync(f).mtimeMs > 60_000) fs.rmSync(f, { force: true });
        else return null;
      } catch {
        // gone: try again
      }
    }
  }
  return null;
}

/**
 * Apply one pending proposal. Throws a Refused without a review token; every other refusal
 * is a result, nothing changed.
 * @param {string} cwd
 * @param {string} id
 * @param {{token:object, scope?:"project"|"user", env?:object, now?:number}} o  scope: where a new skill goes (the user's choice)
 * @returns {Promise<{ok:boolean, why?:string, outdated?:boolean, text?:string, ops?:object[]}>}
 */
export async function applyProposal(cwd, id, { token, scope = null, env = process.env, now = Date.now() } = {}) {
  must(token);
  const release = lock(cwd, id);
  if (!release) return { ok: false, why: "another review is applying it right now" };
  // Applying a NEW skill checks the project's weekly cap and listing budget (a pack's beforeApply) and then writes: two reviews applying two
  // different new skills at once could each pass the check. So a second lock, for the project, is held from the check to the status written.
  let releaseSkills = null;
  if (getProposal(cwd, id)?.kind === "skill-new") {
    releaseSkills = lock(cwd, "new-skill");
    if (!releaseSkills) {
      release();
      return { ok: false, why: "another review is adding a skill right now: try again in a moment" };
    }
  }
  try {
    return await applyLocked(cwd, id, { token, scope, env, now });
  } finally {
    releaseSkills?.();
    release();
  }
}

/** Why a record whose signature doesn't verify is refused: stored by an older version (needs a fresh review), or not this install's. */
function refuseRecord(p) {
  if (isLegacyRecord(p)) return { ok: false, legacy: true, why: "it was stored by an older version of this wrap-up (its project and status were not signed): it needs a fresh review, look at it again and accept it once more" };
  return { ok: false, why: "the record wasn't made by this install's wrap-up (its signature doesn't match): reject it" };
}

/**
 * A record from before version 2 signatures, still genuine under the old scheme: signed anew, as pending, so the user can look at
 * it again. Never an apply: the review calls it when an accept meets such a record. Needs the token.
 */
export function rereviewProposal(cwd, id, { token, now = Date.now() } = {}) {
  must(token);
  const p = getProposal(cwd, id);
  if (!p || !isLegacyRecord(p)) return { ok: false, why: "that isn't a record from before version 2 signatures" };
  if (p.status !== "pending") return { ok: false, why: `it isn't waiting (${p.status})` };
  updateProposal(cwd, id, { sv: 2, status: "pending", rereviewed_at: now });
  return { ok: true };
}

// The core kinds' apply functions, bound onto their registry rows (apply.mjs is the module that owns this code).
bindKind("apply", {
  "skill-new": (ctx) => applySkillNew(ctx),
  "skill-update": (ctx) => applySkillEdit(ctx),
  "skill-lesson": (ctx) => applySkillEdit(ctx),
  "doc-update": (ctx) => applyDocEdit(ctx),
  "doc-new": (ctx) => applyDocNew(ctx),
  "test-gap": (ctx) => applyTestGap(ctx),
  learning: (ctx, token) => applyLearning(ctx, token),
  "skill-retire": (ctx) => applySkillRetire(ctx),
  "rule-suggest": (ctx) => applyRule(ctx),
  "rule-retire": (ctx) => applyRetireRule(ctx),
  "memory-file": (ctx) => applyMemoryFile(ctx),
  "recurring-mistake": (ctx, token) => applyRecurring(ctx, token),
  "memory-stale": (ctx, token) => applyStale(ctx, token),
  "backlog-item": (ctx) => applyBacklog(ctx),
  "eval-case": (ctx) => applyEval(ctx),
  "setup-hint": () => ({ ok: false, why: "a setup hint is text only and is never applied: do it by hand, then reject it (x) to clear it" }),
});

// What differs in an undo, per kind: strictSig (a record signed before the kind was part of the signature is refused),
// allowRefused(rel) (a protected project file the undo may still restore), extraRoot(cwd, real, env) (one more place it may write),
// ourLine(cur, op) (the text with only this proposal's own line taken out, when the file changed since) and write (how a file is put back).
bindKind("undo", {
  "rule-suggest": { strictSig: true, allowRefused: (rel) => INSTRUCTION_FILES.includes(rel), ourLine: (cur, op) => (typeof op.rule === "string" ? removeRule(cur, op.rule) : null) },
  "rule-retire": {
    strictSig: true,
    allowRefused: (rel) => INSTRUCTION_FILES.includes(rel),
    // The file moved on: the retired line goes back under its heading, unless it is there again already.
    ourLine: (cur, op) => {
      const r = typeof op.retired === "string" ? insertRule(cur, op.retired) : null;
      return r?.ok && !r.same ? r.text : null;
    },
  },
  "memory-file": {
    strictSig: true,
    extraRoot: (cwd, real, env) => {
      const t = memoryTarget(cwd, env);
      return t.ok && realOrResolved(t.file) === real ? t.root : null;
    },
    write: (op, text, expectSha, { cwd, env }) => replaceMemoryFile(op.path, text, { cwd, env, expectSha }),
  },
  "backlog-item": { ourLine: (cur, op) => (typeof op.line === "string" ? removeLineOnce(cur, op.line) : null) },
});

/**
 * A pack's post-apply steps (augment rows, afterApply). The write is already done, so an augment can only add to the result:
 * it gets a frozen copy of the proposal and of the result (and the named operation ctx.sealMapAccepted(args), which apply runs with the review token: a row never holds the token), may return {ok:true, text} (the text is appended to the line the user
 * sees, at most 300 characters), and can change nothing else: not the ops the undo record is made from, not the status. An error
 * or a bad return is logged to stderr and dropped; it never fails an apply that was written.
 */
export async function runAfterApply(ctx, result) {
  let r = result;
  const { token, ...rest } = ctx;
  for (const aug of augmentsFor(ctx.p.kind, "afterApply")) {
    // No row is handed the token. A row that needs a user-only step asks apply to run a NAMED operation, and apply runs it with the token:
    // `sealMapAccepted({ root, project, rel, text })` (the map's accepted seal, packs/map/seal.mjs). Nothing else can be done with it.
    const sealMapAccepted = async (args) => (await import("../packs/map/seal.mjs")).sealAccepted({ ...args, token });
    try {
      const more = await aug({ ...rest, p: frozenCopy(ctx.p), sealMapAccepted }, frozenCopy(r));
      if (more && more.ok === true && typeof more.text === "string" && more.text.trim()) r = { ...r, text: `${r.text} ${more.text.replace(/\s+/g, " ").trim().slice(0, 300)}` };
    } catch (e) {
      process.stderr.write(`wrap-up: a pack's post-apply step for ${ctx.p.kind} failed and was skipped (${String(e?.message ?? e).slice(0, 160)})\n`);
    }
  }
  return r;
}

/**
 * A pack's last check before the write (augment rows, beforeApply): it gets a frozen copy of the proposal and may refuse ({ ok: false,
 * why }); anything else it returns is ignored. A check that throws refuses too (a gate that cannot run does not wave a change through).
 * → null, or { ok: false, why }.
 */
export async function runBeforeApply(ctx) {
  for (const check of augmentsFor(ctx.p.kind, "beforeApply")) {
    try {
      const v = await check({ cwd: ctx.cwd, id: ctx.id, scope: ctx.scope, env: ctx.env, now: ctx.now, p: frozenCopy(ctx.p) });
      if (v && v.ok === false) return { ok: false, why: String(v.why ?? "refused by a check on this kind").slice(0, 200) };
    } catch {
      return { ok: false, why: "a check on this kind could not run, so nothing was applied: try again" };
    }
  }
  return null;
}

async function applyLocked(cwd, id, { token, scope, env, now }) {
  const p = getProposal(cwd, id);
  if (!p) return { ok: false, why: "no such proposal" };
  if (p.status !== "pending") return { ok: false, why: `it isn't waiting (${p.status})` };
  if (p.flagged) return { ok: false, why: "it is flagged (reasons shown in review): reject it, or edit it until it is clean" };
  const kind = KINDS[p.kind];
  if (!kind) return { ok: false, why: "an unknown kind" };
  // The stored record is checked as if it came from outside. Its signature first: a record this
  // install's submit or review didn't write is refused, whatever it says.
  if (!verifyRecord(p, proposalScope(cwd))) return refuseRecord(p);
  const v = validateProposal({ ...p, evidence: p.evidence }, { env });
  if (!v.ok) return { ok: false, why: `the record is malformed (${v.why})` };
  const flags = contentFlags(p, skillFiles(cwd, p, env));
  if (flags.length) return { ok: false, why: `it screens as ${flags[0]}: reject it` };
  if (p.target && p.kind !== "learning" && !KINDS[p.kind].refTarget && excluded(p.target)) return { ok: false, why: "its path is excluded in your settings" };
  // The diff the user saw is the diff apply would write: recomputed from the body, the edits and the file as it is now.
  if (p.diff !== undefined) {
    const d = expectedDiff(cwd, p, env);
    if (d === null) return { ok: false, why: "its target can't be read", outdated: true };
    if (!withinDiffCap(d)) return { ok: false, why: "the change is over 200 lines" };
    if (d.text !== p.diff) {
      // A file the user changed since the proposal moves the diff too: that is "outdated", not a forgery.
      if (p.base_sha256 && currentBase(cwd, p, env) !== p.base_sha256) {
        updateProposal(cwd, id, { status: "outdated", outdated_at: now, updated_at: now });
        return { ok: false, why: p.kind.startsWith("skill") ? "the skill changed since the proposal" : "you edited this file since the proposal", outdated: true };
      }
      return { ok: false, why: "the stored diff isn't what this would write: the record was altered; reject it" };
    }
  }
  const ctx = { cwd, id, p, scope, env, now };
  // A pack's last check (the trigger gate for a skill change): on the files as they are now, before anything is written.
  const blocked = await runBeforeApply(ctx);
  if (blocked) return blocked;
  // The kind's own row does it (apply); a kind with none is not applied. A pack's augment rows add post-apply steps (they never refuse: the write is done).
  const run = slotOf(p.kind, "apply");
  let r = run ? await run(ctx, token) : { ok: false, why: "not applied in this version" };
  // (the review token goes along only to the named operation a post-apply step may ask for: ctx.sealMapAccepted, the map's seal)
  if (r.ok) r = await runAfterApply({ ...ctx, token }, r);
  if (r.outdated) {
    updateProposal(cwd, id, { status: "outdated", outdated_at: now, updated_at: now });
    return r;
  }
  if (!r.ok) return r;
  recordUndo(cwd, p, r.ops, now);
  updateProposal(cwd, id, { status: "applied", applied_at: now, updated_at: now, ...(p.kind === "skill-new" && (scope === "project" || scope === "user") ? { applied_scope: scope } : {}), applied_to: r.ops.map((o) => o.display ?? o.path ?? `note #${o.id}`) });
  if (p.session) recordAccepted(cwd, p.session);
  return { ok: true, text: r.text, ops: r.ops };
}

const refuseWith = (e) => ({ ok: false, why: e instanceof Refused || e instanceof MemoryFileRefused ? e.message : `couldn't write it (${e.code ?? e.message})`, ...(e.code === "CHANGED" ? { outdated: true } : {}) });

// skills -----------------------------------------------------------------------------------

function applySkillNew({ cwd, p, scope, env }) {
  if (!["project", "user"].includes(scope)) return { ok: false, why: "choose where the skill goes: the project or your user skills folder" };
  if (!SKILL_NAME.test(p.target)) return { ok: false, why: "not a skill name" };
  const sk = parseSkill(p.body);
  if (sk.name !== p.target || !sk.description) return { ok: false, why: "the skill's front matter doesn't name it" };
  if (!skillsInside(scope, cwd, env)) return { ok: false, why: "the project's skills folder leads outside the project" };
  const file = skillFile(scope, p.target, cwd, env);
  const dirs = newDirs(file);
  try {
    writeInside(skillsDir(scope, cwd, env), file, p.body, { create: true });
  } catch (e) {
    if (e.code === "EXISTS") return { ok: false, why: "a skill with that name exists: it isn't overwritten" };
    return refuseWith(e);
  }
  return { ok: true, text: `Created the ${scope} skill ${p.target}.`, ops: [{ type: "create", path: file, after: sha256(p.body), display: `${scope} skill ${p.target}`, dirs }] };
}

function applySkillEdit({ cwd, p, env }) {
  if (!SKILL_NAME.test(p.target) || !["project", "user"].includes(p.scope)) return { ok: false, why: "no skill to edit" };
  if (!skillsInside(p.scope, cwd, env)) return { ok: false, why: "the project's skills folder leads outside the project" };
  const file = skillFile(p.scope, p.target, cwd, env);
  if (lossy(file)) return { ok: false, why: LOSSY_WHY };
  const before = readText(file);
  if (before === null) return { ok: false, why: "the skill is gone", outdated: true };
  if (sha256(before) !== p.base_sha256) return { ok: false, why: "the skill changed since the proposal", outdated: true };
  const r = applyEdits(before, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return { ok: false, why: r.why, outdated: true };
  try {
    writeInside(skillsDir(p.scope, cwd, env), file, r.text, { expectSha: p.base_sha256 });
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: `Updated the ${p.scope} skill ${p.target}.`, ops: [{ type: "modify", path: file, before, after: sha256(r.text), display: `${p.scope} skill ${p.target}` }] };
}

function applySkillRetire({ cwd, id, p, env, now }) {
  if (!SKILL_NAME.test(p.target) || !["project", "user"].includes(p.scope)) return { ok: false, why: "no skill to retire" };
  const r = resolveRetire(cwd, p.target, p.scope, env);
  if (!r.ok) return { ok: false, why: r.why, outdated: r.why === "the skill is gone" };
  if (r.tree !== p.base_sha256) return { ok: false, why: "the skill changed since the proposal", outdated: true };
  const to = path.join(archiveRoot(cwd), `${p.scope}-${p.target}-${stamp(now)}-${String(id).slice(-6)}`);
  if (fs.existsSync(to)) return { ok: false, why: "its archive place is taken" };
  try {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    moveDir(r.dir, to);
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: `Moved the ${p.scope} skill ${p.target} to the archive (it is not deleted).`, ops: [{ type: "move", from: r.dir, to, tree: r.tree, display: `${p.scope} skill ${p.target}` }] };
}

// rule -----------------------------------------------------------------------------------------

function applyRule({ cwd, p }) {
  const plan = planRule(cwd, p);
  if (!plan.ok) return { ok: false, why: plan.why };
  if (plan.allSame) return { ok: true, text: "That rule is already there.", ops: [{ type: "none", display: "rule (already there)" }] };
  if (!withinDiffCap(plan.diff)) return { ok: false, why: "the change is over 200 lines" };
  const changed = plan.items.filter((i) => !i.same);
  const failed = writeAll(cwd, changed);
  if (failed) return failed;
  return { ok: true, text: `Added the rule to ${changed.map((i) => i.name).join(" and ")} (left uncommitted).`, ops: changed.map((it) => ({ type: "modify", path: it.abs, before: it.before, after: sha256(it.next), display: it.name, rule: ruleLine(p.text) })) };
}

/** Write each file's next text, all or none. → null, or the refusal. */
function writeAll(cwd, items) {
  const done = [];
  try {
    for (const it of items) {
      writeInside(cwd, it.abs, it.next, { expectSha: sha256(it.before) });
      done.push(it);
    }
  } catch (e) {
    // All or none: what was written first is put back.
    for (const it of done) {
      try {
        writeInside(cwd, it.abs, it.before, { expectSha: sha256(it.next) });
      } catch {
        // the user's file moved on; it is left as it is
      }
    }
    return refuseWith(e);
  }
  return null;
}

function applyRetireRule({ cwd, p }) {
  const plan = planRetire(cwd, p);
  if (!plan.ok) return { ok: false, why: plan.why, outdated: true };
  const failed = writeAll(cwd, plan.items);
  if (failed) return failed;
  return { ok: true, text: `Removed the rule from ${plan.items.map((i) => i.name).join(" and ")} (left uncommitted).`, ops: plan.items.map((it) => ({ type: "modify", path: it.abs, before: it.before, after: sha256(it.next), display: it.name, retired: ruleLine(p.text) })) };
}

// memory file, backlog, eval ----------------------------------------------------------------

function applyMemoryFile({ cwd, p, env, now }) {
  const t = memoryTarget(cwd, env);
  if (!t.ok) return { ok: false, why: t.why };
  if (lossy(t.file)) return { ok: false, why: LOSSY_WHY };
  const before = readText(t.file);
  const add = planMemoryAppend(before ?? "", [{ learning: { type: p.type ?? "decision", text: p.text, confidence: p.confidence ?? 0.6, evidence_quote: null, tags: [] } }], p.session ?? null, new Date(now).toISOString());
  if (!add || !/^- \*\*/m.test(add)) return { ok: true, text: "That is already in the memory file.", ops: [{ type: "none", display: "memory file (already there)" }] };
  const next = (before ?? "") + add;
  const dirs = before === null ? newDirs(t.file) : [];
  try {
    // The one checked writer: no link on the way, a real place inside the project's own folders.
    if (before === null) appendMemoryFile(t.file, next, { cwd, env });
    else replaceMemoryFile(t.file, next, { cwd, env, expectSha: sha256(before) });
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: `Added the note to the project's memory file (${t.destination}).`, ops: [{ type: before === null ? "create" : "modify", path: t.file, ...(before === null ? {} : { before }), after: sha256(next), display: "memory file", dirs }] };
}

function applyBacklog({ cwd, p, env }) {
  // The opt-in is checked again here: a backlog the user switched off, or moved, is not written.
  if (backlogFor(cwd, readConfig({ env })) !== p.target) return { ok: false, why: "the backlog file chosen for this project changed (or was switched off)" };
  const r = resolveBacklog(cwd, p.target);
  if (!r.ok) return { ok: false, why: r.why };
  if (r.exists && lossy(r.abs)) return { ok: false, why: LOSSY_WHY };
  const before = r.exists ? readText(r.abs) : null;
  const line = backlogLine(p);
  const ctxProblem = before === null ? null : openContext(before);
  if (ctxProblem) return { ok: false, why: `${ctxProblem}: refused` };
  if (before !== null && before.split(/\r?\n/).some((l) => l.trim() === line.trim())) return { ok: true, text: "That item is already in the backlog.", ops: [{ type: "none", display: "backlog (already there)" }] };
  const eol = before?.includes("\r\n") ? "\r\n" : "\n";
  const next = before === null ? `# Backlog${eol}${eol}${line}${eol}` : `${before}${before === "" || before.endsWith("\n") ? "" : eol}${line}${eol}`;
  try {
    writeInside(cwd, r.abs, next, before === null ? { create: true } : { expectSha: sha256(before) });
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: `Added the item to ${r.rel} (left uncommitted).`, ops: [{ type: before === null ? "create" : "modify", path: r.abs, ...(before === null ? {} : { before }), after: sha256(next), display: r.rel, dirs: [], line }] };
}

function applyEval({ cwd, p }) {
  const t = resolveEval(cwd, p.target);
  if (!t.ok) return { ok: false, why: t.why, ...(/exists/.test(t.why) ? { outdated: true } : {}) };
  // The record names a case, not a path: the path it becomes is judged against the user's excludes here.
  if (excluded(t.rel)) return { ok: false, why: "its path is excluded in your settings" };
  const text = evalText(p);
  try {
    writeInside(cwd, t.abs, text, { create: true });
  } catch (e) {
    if (e.code === "EXISTS") return { ok: false, why: "that file now exists", outdated: true };
    return refuseWith(e);
  }
  return { ok: true, text: `Wrote the eval case draft ${t.rel} (left uncommitted).`, ops: [{ type: "create", path: t.abs, after: sha256(text), display: t.rel, dirs: [] }] };
}

// docs --------------------------------------------------------------------------------------

function applyDocEdit({ cwd, p }) {
  const t = resolveDocTarget(cwd, p.target, { create: false });
  if (!t.ok) return { ok: false, why: t.why };
  if (lossy(t.abs)) return { ok: false, why: LOSSY_WHY };
  const before = readText(t.abs);
  if (before === null) return { ok: false, why: "the file is gone", outdated: true };
  if (sha256(before) !== p.base_sha256) return { ok: false, why: "you edited this file since the proposal", outdated: true };
  const r = applyEdits(before, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return { ok: false, why: r.why, outdated: true };
  try {
    writeInside(cwd, t.abs, r.text, { expectSha: p.base_sha256 });
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: `Edited ${t.rel} (left uncommitted).`, ops: [{ type: "modify", path: t.abs, before, after: sha256(r.text), display: t.rel }] };
}

function applyDocNew({ cwd, p }) {
  const t = resolveDocTarget(cwd, p.target, { create: true });
  if (!t.ok) return { ok: false, why: t.why, ...(/exists/.test(t.why) ? { outdated: true } : {}) };
  const dirs = newDirs(t.abs);
  try {
    writeInside(cwd, t.abs, p.body, { create: true });
  } catch (e) {
    if (e.code === "EXISTS") return { ok: false, why: "that file now exists", outdated: true };
    return refuseWith(e);
  }
  return { ok: true, text: `Created ${t.rel} (left uncommitted).`, ops: [{ type: "create", path: t.abs, after: sha256(p.body), display: t.rel, dirs }] };
}

// test gap (the handoff kind is the handoff pack's: packs/handoff/kind.mjs, review.mjs) -------------------------------------------------------------------------

const stamp = (now) => new Date(now).toISOString().replace(/[-:]/g, "").slice(0, 13).replace("T", "-");

function applyTestGap({ cwd, p }) {
  const dir = path.join(projectDataDir(cwd), "handoffs");
  const file = path.join(dir, "test-gaps.md");
  if (lossy(file)) return { ok: false, why: LOSSY_WHY };
  const before = readText(file);
  const line = `- [ ] ${p.text.replace(/\s+/g, " ").trim()}${p.session ? ` _(session ${String(p.session).slice(0, 8)})_` : ""}`;
  const next = before === null ? `# Test gaps\n\nWhat sessions showed untested. Never test code: lines to pick up.\n\n${line}\n` : `${before.replace(/\s*$/, "")}\n${line}\n`;
  const dirs = before === null ? newDirs(file) : [];
  try {
    writeInside(path.dirname(dir), file, next, before === null ? { create: true } : { expectSha: sha256(before) });
  } catch (e) {
    return refuseWith(e);
  }
  return { ok: true, text: "Added the test gap to the project's list.", ops: [{ type: before === null ? "create" : "modify", path: file, ...(before === null ? {} : { before }), after: sha256(next), display: "test-gaps.md", dirs }] };
}

// learning ----------------------------------------------------------------------------------

async function applyLearning({ cwd, p, now, env = process.env }, token) {
  const ep = await import("../memory/episodic.mjs");
  const rs = await import("../memory/review-service.mjs");
  const { projectIdOf } = await import("../memory/projects.mjs");
  const handle = await ep.db();
  if (!handle) return { ok: false, why: "the memory store can't be opened" };
  const root = path.resolve(cwd);
  const slug = ep.projectSlug(root);
  const id = await ep.insertLearning({ sessionId: null, projectSlug: slug, projectPath: root, projectId: projectIdOf(root), category: p.type ?? "pattern", text: p.text, evidence: p.evidence?.[0] ?? null, confidence: p.confidence ?? 0.6, tags: p.tags ?? ["wrapup"], origin: "agent", captureRef: `wrapup:${p.id}` });
  if (id == null) return { ok: true, text: "That note is already in your memory.", ops: [{ type: "none", display: "note (already known)" }] };
  rs.acceptLearning(handle, token, id, { appliedTo: "memory:project", now: new Date(now) });
  // The markdown mirror goes through the checked writer; what it did is recorded so that undo takes it out again.
  const op = { type: "learning", id, slug, display: `note #${id}` };
  let where = "";
  try {
    const t = memoryTarget(cwd, env);
    if (!t.ok) throw new Refused(t.why, "OUTSIDE");
    const before = lossy(t.file) ? null : readText(t.file);
    if (lossy(t.file)) throw new Refused(LOSSY_WHY);
    const add = planMemoryAppend(before ?? "", [{ learning: { type: p.type ?? "pattern", text: p.text, evidence_quote: p.evidence?.[0] ?? null, confidence: p.confidence ?? 0.6, tags: ["wrapup"] } }], null, new Date(now).toISOString());
    if (add) {
      const dirs = before === null ? newDirs(t.file) : [];
      appendMemoryFile(t.file, add, { cwd, env });
      Object.assign(op, { file: t.file, created: before === null, added: sha256(add), dirs });
      where = ` (memory file: ${t.destination})`;
    }
  } catch (e) {
    // the note is accepted; the markdown mirror is best effort (a link or a place outside the project is refused here, and said)
    where = ` (the memory file was not written: ${e instanceof Refused || e instanceof MemoryFileRefused ? e.message : "it couldn't be written"})`;
  }
  return { ok: true, text: `Accepted the note #${id}: it reaches your sessions in this project${where}.`, ops: [op] };
}

/** A mistake that came back: a note naming it and the count, tagged so the mistakes report can find it. */
async function applyRecurring(ctx, token) {
  const { cwd, p } = ctx;
  const n = (await notesById(cwd, [p.target])).get(Number(p.target));
  if (!n || n.sha !== p.base_sha256) return { ok: false, why: "the note it names changed or is gone", outdated: true };
  const text = `${p.text} (a recurring mistake: seen ${p.count ?? n.count} times; see the mistakes report)`;
  return applyLearning({ ...ctx, p: { ...p, type: "gotcha", text, tags: ["wrapup", "recurring-mistake"] } }, token);
}

/** A note the session contradicted: archived in the store (not served, still listed). A note a rule is built on is left alone. */
async function applyStale(ctx, token) {
  const { cwd, p } = ctx;
  const n = (await notesById(cwd, [p.target])).get(Number(p.target));
  if (!n || n.sha !== p.base_sha256) return { ok: false, why: "the note changed or is gone", outdated: true };
  const ep = await import("../memory/episodic.mjs");
  const rs = await import("../memory/review-service.mjs");
  const handle = await ep.db();
  if (!handle) return { ok: false, why: "the memory store can't be opened" };
  if (!rs.archiveStale(handle, token, [n.id], { projectSlug: ep.projectSlug(path.resolve(cwd)) })) return { ok: false, why: "that note is in use by a rule, or isn't active: it is left alone" };
  return { ok: true, text: `Marked note #${n.id} stale: it is no longer served in sessions (its line in a memory file, if any, stays until you edit it).`, ops: [{ type: "stale", id: n.id, display: `note #${n.id}` }] };
}

// reject, undo --------------------------------------------------------------------------------

/** Reject a pending (or outdated) proposal: it leaves a keyed hash, so it isn't proposed again. Needs the token. */
export function rejectProposal(cwd, id, { token, now = Date.now() } = {}) {
  must(token);
  const p = getProposal(cwd, id);
  if (!p || !["pending", "outdated", "expired"].includes(p.status)) return { ok: false, why: "no such proposal waiting" };
  if (p.key) recordRejected(cwd, p.key, { now });
  updateProposal(cwd, id, { status: "rejected", rejected_at: now, updated_at: now });
  return { ok: true };
}

/**
 * Where an undo may touch: the project (not a protected file), the user's skills folder, the project's data folder.
 * Two kinds have one more place each, and only for their own record: a rule's undo may restore CLAUDE.md and AGENTS.md at the
 * project's root, a memory file's undo may restore the project's memory file. → root or null.
 */
export function undoRoot(cwd, file, env, kind = null) {
  const real = realOrResolved(file);
  const project = realOrResolved(cwd);
  if (inside(project, real)) {
    const rel = path.relative(project, real).split(path.sep).join("/");
    if (!refusedPath(rel) || slotOf(kind, "undo")?.allowRefused?.(rel)) return path.resolve(cwd);
  }
  const extra = slotOf(kind, "undo")?.extraRoot?.(cwd, real, env);
  if (extra) return extra;
  // The project's data folder sits inside the project for an own-folder repository: it is only for handoffs.
  const data = projectDataDir(cwd);
  if (inside(realOrResolved(data), real) && path.relative(realOrResolved(data), real).split(path.sep)[0] === "handoffs") return data;
  const user = userSkillsDir(env);
  if (inside(realOrResolved(user), real)) return user;
  return null;
}

/**
 * Undo an applied proposal: restores every file it changed, unless a file changed since (then
 * nothing is touched). Every path in the record is checked against the allowed folders again,
 * and the record's signature must be this install's. Needs the token.
 */
export async function undoProposal(cwd, id, { token, env = process.env, now = Date.now() } = {}) {
  must(token);
  const rec = readJson(undoFile(cwd, id));
  const p = getProposal(cwd, id);
  if (!rec || !p || p.status !== "applied") return { ok: false, why: "that proposal isn't applied (or has no undo record)" };
  // Signed with its kind; a record from before the kind was signed is honoured only for kinds whose paths don't depend on it.
  const legacyOk = !slotOf(rec.kind, "undo")?.strictSig && verifyJson({ id: rec.id, ops: rec.ops }, rec.sig);
  if (!Array.isArray(rec.ops) || !(verifyJson({ id: rec.id, kind: rec.kind, ops: rec.ops }, rec.sig) || legacyOk)) return { ok: false, why: "the undo record wasn't made by this install: nothing was undone" };
  // Check first, change after: any file that moved on, or a path outside the allowed folders, blocks the whole undo.
  const roots = new Map();
  // What each modified file is written back as, and the hash it must still have just before: the exact text it was before this
  // proposal, or, when a later change sits on top of ours, the file with only our own line taken out.
  const back = new Map();
  for (const op of rec.ops) {
    if (op.type === "move") {
      // A retired skill: the archived copy is still the tree that was moved, and its old place is free and is a skills folder's child.
      const skillsHere = [skillsDir("project", cwd, env), skillsDir("user", cwd, env)].map((d) => realOrResolved(d));
      if (!skillsHere.includes(path.dirname(realOrResolved(op.from))) || !SKILL_NAME.test(path.basename(op.from))) return { ok: false, why: `${op.display ?? "a skill"} is outside the folders an undo may touch: nothing was undone` };
      if (!inside(realOrResolved(archiveRoot(cwd)), realOrResolved(op.to))) return { ok: false, why: `${op.display ?? "a skill"}'s archive is outside the archive folder: nothing was undone` };
      if (fs.existsSync(op.from)) return { ok: false, why: `${op.display ?? "the skill"} has a skill of that name again: nothing was undone` };
      const t = fs.existsSync(op.to) ? skillTree(op.to) : { ok: false };
      if (!t.ok || t.tree !== op.tree) return { ok: false, why: `${op.display ?? "the archived skill"} is gone or changed in the archive: nothing was undone` };
      continue;
    }
    if (op.type !== "create" && op.type !== "modify") continue;
    const root = undoRoot(cwd, op.path, env, rec.kind);
    if (!root) return { ok: false, why: `${op.display ?? "a file"} is outside the folders an undo may touch: nothing was undone` };
    roots.set(op, root);
    const cur = readText(op.path);
    if (cur === null) return { ok: false, why: `${op.display ?? op.path} is gone` };
    if (sha256(cur) === op.after) {
      back.set(op, { text: op.before, expect: op.after });
      continue;
    }
    // Changed since (another rule or item was added after, a line of yours): our own line comes out if it is still there exactly once.
    let text = null;
    if (op.type === "modify") text = slotOf(rec.kind, "undo")?.ourLine?.(cur, op) ?? null;
    if (text === null) {
      const ours = typeof op.rule === "string" || typeof op.line === "string";
      return { ok: false, why: ours ? `${op.display ?? op.path} changed since, and the line this added isn't there exactly once any more (outside ad's blocks): nothing was undone. If a later rule sits on it, undo that one first, or take the line out by hand.` : `${op.display ?? op.path} changed since: nothing was undone` };
    }
    back.set(op, { text, expect: sha256(cur) });
  }
  const done = [];
  for (const op of rec.ops) {
    if (op.type === "move") {
      fs.mkdirSync(path.dirname(op.from), { recursive: true });
      moveDir(op.to, op.from);
      done.push(op.display);
    } else if (op.type === "stale") {
      const ep = await import("../memory/episodic.mjs");
      const rs = await import("../memory/review-service.mjs");
      const handle = await ep.db();
      if (handle) rs.reviveArchived(handle, token, op.id, ep.projectSlug(path.resolve(cwd)));
      done.push(op.display);
    } else if (op.type === "modify") {
      const put = slotOf(rec.kind, "undo")?.write;
      if (put) put(op, back.get(op).text, back.get(op).expect, { cwd, env });
      else writeInside(roots.get(op), op.path, back.get(op).text, { expectSha: back.get(op).expect });
      done.push(op.display);
    } else if (op.type === "create") {
      fs.rmSync(op.path, { force: true });
      // Only the folders this proposal made, deepest first, and only when nothing else is in them.
      for (const d of Array.isArray(op.dirs) ? op.dirs : []) {
        if (!inside(realOrResolved(roots.get(op)), realOrResolved(d)) && realOrResolved(d) !== realOrResolved(roots.get(op))) continue;
        try {
          fs.rmdirSync(d);
        } catch {
          // not empty, or not ours
        }
      }
      done.push(op.display);
    } else if (op.type === "learning") {
      const ep = await import("../memory/episodic.mjs");
      const rs = await import("../memory/review-service.mjs");
      const handle = await ep.db();
      if (handle) {
        // The memory file is found again here, never taken from the record; the checked writer judges it.
        const t = memoryTarget(cwd, env);
        // A file this apply made, still holding only what it added, goes again (before the note's line is taken out of it).
        const cur = t.ok && op.created === true && typeof op.added === "string" ? readText(t.file) : null;
        const madeHere = cur !== null && sha256(cur) === op.added;
        rs.archiveLearning(handle, token, op.id, op.slug, { memoryFile: t.ok && !madeHere ? t.file : undefined, cwd: path.resolve(cwd) });
        if (madeHere) {
          fs.rmSync(t.file, { force: true });
          for (const d of Array.isArray(op.dirs) ? op.dirs : []) {
            try {
              if (inside(realOrResolved(path.dirname(t.file)), realOrResolved(d)) || realOrResolved(d) === realOrResolved(path.dirname(t.file))) fs.rmdirSync(d);
            } catch {
              // not empty, or not ours
            }
          }
        }
      }
      done.push(op.display);
    }
  }
  updateProposal(cwd, id, { status: "undone", undone_at: now, updated_at: now });
  return { ok: true, text: `Undone: ${done.join(", ") || "nothing to undo"}.` };
}

export const undoRecord = (cwd, id) => readJson(undoFile(cwd, id));
