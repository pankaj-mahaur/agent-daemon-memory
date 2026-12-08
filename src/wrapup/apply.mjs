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
// A file the user edited since the proposal was made (its sha256 isn't the proposal's base) is
// never merged: the proposal becomes outdated. Every applied change keeps a reverse record;
// undo restores it unless the file changed since. Nothing is staged, committed or pushed.

import fs from "node:fs";
import path from "node:path";
import { isReviewToken } from "../memory/review-service.mjs";
import { projectDataDir } from "../memory/project-dir.mjs";
import { screenPrompt } from "../memory/prompt-screen.mjs";
import { KINDS, SKILL_NAME } from "./kinds.mjs";
import { validateProposal } from "./schema.mjs";
import { applyEdits } from "./diff.mjs";
import { parseSkill, skillsDir } from "./skills.mjs";
import { resolveDocTarget } from "./docs.mjs";
import { getProposal, updateProposal, recordRejected } from "./store.mjs";
import { recordAccepted } from "./state.mjs";
import { inside, readJson, realOrResolved, sha256, sub, writeJson } from "./util.mjs";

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

const undoFile = (cwd, id) => path.join(sub(cwd, "undo"), `${String(id).replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
const readText = (f) => {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return null;
  }
};

/** Write inside an allowed root only: no `..`, no symlink out, the target not a link. */
function writeInside(root, abs, text, { create = false } = {}) {
  const realRoot = realOrResolved(root);
  const target = path.resolve(abs);
  if (!inside(path.resolve(root), target) && !inside(realRoot, realOrResolved(target))) throw new Refused("outside the allowed folder", "OUTSIDE");
  let anc = path.dirname(target);
  while (!fs.existsSync(anc) && anc !== path.dirname(anc)) anc = path.dirname(anc);
  if (!(realOrResolved(anc) === realRoot || inside(realRoot, realOrResolved(anc)))) throw new Refused("a folder on the path leaves the allowed folder", "OUTSIDE");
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
  fs.renameSync(tmp, target);
}

function recordUndo(cwd, p, ops, now) {
  writeJson(undoFile(cwd, p.id), { id: p.id, kind: p.kind, title: p.title, session: p.session, at: now, ops });
}

const skillFile = (scope, name, cwd, env) => path.join(skillsDir(scope, cwd, env), name, "SKILL.md");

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
  const p = getProposal(cwd, id);
  if (!p) return { ok: false, why: "no such proposal" };
  if (p.status !== "pending") return { ok: false, why: `it isn't waiting (${p.status})` };
  if (p.flagged) return { ok: false, why: "it is flagged (reasons shown in review): reject it, or edit it until it is clean" };
  const kind = KINDS[p.kind];
  if (!kind) return { ok: false, why: "an unknown kind" };
  // What is on disk is what counts: the stored record is re-validated and re-screened, so a
  // record written into the folder by something else gains nothing.
  const v = validateProposal({ ...p, evidence: p.evidence });
  if (!v.ok) return { ok: false, why: `the record is malformed (${v.why})` };
  const flags = screenPrompt([p.title, p.why, p.body, p.text, p.append, ...(p.edits ?? []).map((e) => e.new)].filter(Boolean).join("\n"), { userWords: false }).flags.filter((f) => f !== "secret");
  if (flags.length) return { ok: false, why: `it screens as ${flags[0]}: reject it` };
  const ctx = { cwd, id, p, scope, env, now };
  let r;
  switch (p.kind) {
    case "skill-new":
      r = applySkillNew(ctx);
      break;
    case "skill-update":
    case "skill-lesson":
      r = applySkillEdit(ctx);
      break;
    case "doc-update":
      r = applyDocEdit(ctx);
      break;
    case "doc-new":
      r = applyDocNew(ctx);
      break;
    case "handoff":
      r = applyHandoff(ctx);
      break;
    case "test-gap":
      r = applyTestGap(ctx);
      break;
    case "learning":
      r = await applyLearning(ctx, token);
      break;
    default:
      r = { ok: false, why: "not applied in this version" };
  }
  if (r.outdated) {
    updateProposal(cwd, id, { status: "outdated", outdated_at: now, updated_at: now });
    return r;
  }
  if (!r.ok) return r;
  recordUndo(cwd, p, r.ops, now);
  updateProposal(cwd, id, { status: "applied", applied_at: now, updated_at: now, applied_to: r.ops.map((o) => o.display ?? o.path ?? `note #${o.id}`) });
  if (p.session) recordAccepted(cwd, p.session);
  return { ok: true, text: r.text, ops: r.ops };
}

// skills -----------------------------------------------------------------------------------

function applySkillNew({ cwd, p, scope, env }) {
  if (!["project", "user"].includes(scope)) return { ok: false, why: "choose where the skill goes: the project or your user skills folder" };
  if (!SKILL_NAME.test(p.target)) return { ok: false, why: "not a skill name" };
  const sk = parseSkill(p.body);
  if (sk.name !== p.target || !sk.description) return { ok: false, why: "the skill's front matter doesn't name it" };
  const dir = skillsDir(scope, cwd, env);
  const file = skillFile(scope, p.target, cwd, env);
  // The project's skills folder is under the project root; the user's is the one place outside it.
  const root = scope === "project" ? cwd : path.dirname(dir);
  try {
    writeInside(root, file, p.body, { create: true });
  } catch (e) {
    if (e.code === "EXISTS") return { ok: false, why: "a skill with that name exists: it isn't overwritten" };
    if (e instanceof Refused) return { ok: false, why: e.message };
    return { ok: false, why: `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: `Created the ${scope} skill ${p.target}.`, ops: [{ type: "create", path: file, after: sha256(p.body), display: `${scope} skill ${p.target}`, dir: path.dirname(file) }] };
}

function applySkillEdit({ cwd, p, env }) {
  if (!SKILL_NAME.test(p.target) || !["project", "user"].includes(p.scope)) return { ok: false, why: "no skill to edit" };
  const file = skillFile(p.scope, p.target, cwd, env);
  const root = p.scope === "project" ? cwd : path.dirname(skillsDir("user", cwd, env));
  const before = readText(file);
  if (before === null) return { ok: false, why: "the skill is gone", outdated: true };
  if (sha256(before) !== p.base_sha256) return { ok: false, why: "the skill changed since the proposal", outdated: true };
  const r = applyEdits(before, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return { ok: false, why: r.why, outdated: true };
  try {
    writeInside(root, file, r.text);
  } catch (e) {
    return { ok: false, why: e instanceof Refused ? e.message : `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: `Updated the ${p.scope} skill ${p.target}.`, ops: [{ type: "modify", path: file, before, after: sha256(r.text), display: `${p.scope} skill ${p.target}` }] };
}

// docs --------------------------------------------------------------------------------------

function applyDocEdit({ cwd, p }) {
  const t = resolveDocTarget(cwd, p.target, { create: false });
  if (!t.ok) return { ok: false, why: t.why };
  const before = readText(t.abs);
  if (before === null) return { ok: false, why: "the file is gone", outdated: true };
  if (sha256(before) !== p.base_sha256) return { ok: false, why: "you edited this file since the proposal", outdated: true };
  const r = applyEdits(before, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return { ok: false, why: r.why, outdated: true };
  try {
    writeInside(cwd, t.abs, r.text);
  } catch (e) {
    return { ok: false, why: e instanceof Refused ? e.message : `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: `Edited ${t.rel} (left uncommitted).`, ops: [{ type: "modify", path: t.abs, before, after: sha256(r.text), display: t.rel }] };
}

function applyDocNew({ cwd, p }) {
  const t = resolveDocTarget(cwd, p.target, { create: true });
  if (!t.ok) return { ok: false, why: t.why, ...(/exists/.test(t.why) ? { outdated: true } : {}) };
  try {
    writeInside(cwd, t.abs, p.body, { create: true });
  } catch (e) {
    if (e.code === "EXISTS") return { ok: false, why: "that file now exists", outdated: true };
    return { ok: false, why: e instanceof Refused ? e.message : `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: `Created ${t.rel} (left uncommitted).`, ops: [{ type: "create", path: t.abs, after: sha256(p.body), display: t.rel, dir: path.dirname(t.abs) }] };
}

// handoff, test gap -------------------------------------------------------------------------

const stamp = (now) => new Date(now).toISOString().replace(/[-:]/g, "").slice(0, 13).replace("T", "-");

function applyHandoff({ cwd, p, now }) {
  const dir = path.join(projectDataDir(cwd), "handoffs");
  const file = path.join(dir, `handoff-${stamp(now)}-${String(p.id).slice(-6)}.md`);
  const text = `# ${p.title}\n\n_Session ${p.session ?? "?"}, written by a wrap-up proposal you accepted._\n\n${p.body.trim()}\n`;
  try {
    writeInside(path.dirname(dir), file, text, { create: true });
  } catch (e) {
    return { ok: false, why: e instanceof Refused ? e.message : `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: `Wrote the handoff ${path.relative(path.resolve(cwd), file) || file}.`, ops: [{ type: "create", path: file, after: sha256(text), display: "handoff", dir }] };
}

function applyTestGap({ cwd, p }) {
  const dir = path.join(projectDataDir(cwd), "handoffs");
  const file = path.join(dir, "test-gaps.md");
  const before = readText(file);
  const line = `- [ ] ${p.text.replace(/\s+/g, " ").trim()}${p.session ? ` _(session ${String(p.session).slice(0, 8)})_` : ""}`;
  const next = before === null ? `# Test gaps\n\nWhat sessions showed untested. Never test code: lines to pick up.\n\n${line}\n` : `${before.replace(/\s*$/, "")}\n${line}\n`;
  try {
    writeInside(path.dirname(dir), file, next, { create: before === null });
  } catch (e) {
    return { ok: false, why: e instanceof Refused ? e.message : `couldn't write it (${e.code ?? e.message})` };
  }
  return { ok: true, text: "Added the test gap to the project's list.", ops: [{ type: before === null ? "create" : "modify", path: file, ...(before === null ? {} : { before }), after: sha256(next), display: "test-gaps.md", dir }] };
}

// learning ----------------------------------------------------------------------------------

async function applyLearning({ cwd, p, now }, token) {
  const ep = await import("../memory/episodic.mjs");
  const rs = await import("../memory/review-service.mjs");
  const { projectIdOf } = await import("../memory/projects.mjs");
  const handle = await ep.db();
  if (!handle) return { ok: false, why: "the memory store can't be opened" };
  const root = path.resolve(cwd);
  const slug = ep.projectSlug(root);
  const id = await ep.insertLearning({ sessionId: p.session ?? null, projectSlug: slug, projectPath: root, projectId: projectIdOf(root), category: p.type ?? "pattern", text: p.text, evidence: p.evidence?.[0] ?? null, confidence: p.confidence ?? 0.6, tags: ["wrapup"], origin: "agent", captureRef: `wrapup:${p.id}` });
  if (id == null) return { ok: true, text: "That note is already in your memory.", ops: [{ type: "none", display: "note (already known)" }] };
  rs.acceptLearning(handle, token, id, { appliedTo: "memory:project", now: new Date(now) });
  let memoryFile = null;
  try {
    const { resolveProjectMemoryPath } = await import("../digest/apply.mjs");
    const { appendToMemory } = await import("../digest/proposals.mjs");
    memoryFile = await resolveProjectMemoryPath(root);
    await appendToMemory(memoryFile, [{ learning: { type: p.type ?? "pattern", text: p.text, evidence_quote: p.evidence?.[0] ?? null, confidence: p.confidence ?? 0.6, tags: ["wrapup"] } }], null, new Date(now).toISOString());
  } catch {
    // the note is accepted; the markdown mirror is best effort
  }
  return { ok: true, text: `Accepted the note #${id}: it reaches your sessions in this project.`, ops: [{ type: "learning", id, slug, memoryFile, display: `note #${id}` }] };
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
 * Undo an applied proposal: restores every file it changed, unless a file changed since (then
 * nothing is touched). Needs the token.
 */
export async function undoProposal(cwd, id, { token, now = Date.now() } = {}) {
  must(token);
  const rec = readJson(undoFile(cwd, id));
  const p = getProposal(cwd, id);
  if (!rec || !p || p.status !== "applied") return { ok: false, why: "that proposal isn't applied (or has no undo record)" };
  // Check first, change after: any file that moved on blocks the whole undo.
  for (const op of rec.ops) {
    if (op.type === "create" || op.type === "modify") {
      const cur = readText(op.path);
      if (cur === null) return { ok: false, why: `${op.display ?? op.path} is gone` };
      if (sha256(cur) !== op.after) return { ok: false, why: `${op.display ?? op.path} changed since: nothing was undone` };
    }
  }
  const done = [];
  for (const op of rec.ops) {
    if (op.type === "modify") {
      fs.writeFileSync(op.path, op.before);
      done.push(op.display);
    } else if (op.type === "create") {
      fs.rmSync(op.path, { force: true });
      // Remove a folder this proposal created, when nothing else is in it.
      if (op.dir && op.type === "create") {
        try {
          fs.rmdirSync(op.dir);
        } catch {
          // not empty, or not ours
        }
      }
      done.push(op.display);
    } else if (op.type === "learning") {
      const ep = await import("../memory/episodic.mjs");
      const rs = await import("../memory/review-service.mjs");
      const handle = await ep.db();
      if (handle) rs.archiveLearning(handle, token, op.id, op.slug, { memoryFile: op.memoryFile ?? undefined });
      done.push(op.display);
    }
  }
  updateProposal(cwd, id, { status: "undone", undone_at: now, updated_at: now });
  return { ok: true, text: `Undone: ${done.join(", ") || "nothing to undo"}.` };
}

export const undoRecord = (cwd, id) => readJson(undoFile(cwd, id));
