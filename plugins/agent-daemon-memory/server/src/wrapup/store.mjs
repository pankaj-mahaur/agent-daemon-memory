// The proposal store (13 §6, §9.2): one JSON file per proposal in the project's
// wrapup/proposals/, with a status. Writing here is what `wrapup_submit` does and ALL it
// does: this module has no apply code. Reading is free for anyone; changing a status to
// "applied" happens only in apply.mjs, behind the review token.
//
// Statuses: pending (waiting; a flagged one is pending with flagged:true and can only be
// rejected or edited), outdated (its target changed since the proposal), expired (14 days
// without a decision; restorable for 7 more), superseded (a newer proposal for the same
// target and base), applied, undone, rejected. Rejections also leave a keyed hash, so the
// same proposal isn't made again.

import fs from "node:fs";
import path from "node:path";
import { DAY_MS, EXPIRY_DAYS, RESTORE_DAYS, listJson, newId, readJson, sha256, sub, wrapupDir, writeJson, normText } from "./util.mjs";
import { KINDS } from "./kinds.mjs";
import { SIGNED, SIGNED_MORE, signRecord, touchesSigned } from "./sign.mjs";

const dir = (cwd) => sub(cwd, "proposals");
/** What a record's signature binds it to: this project's wrap-up folder name (its project id). */
export const proposalScope = (cwd) => path.basename(wrapupDir(cwd));
const fileOf = (cwd, id) => path.join(dir(cwd), `${String(id).replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
const rejectedFile = (cwd) => path.join(sub(cwd, "ledger"), "rejected.json");

export const LIVE = new Set(["pending"]);

/** Store a new pending proposal. → the record. */
// Strictly increasing within a process: proposals saved in one call keep the order they were given in.
let lastCreated = 0;

export function addProposal(cwd, rec, { now = Date.now() } = {}) {
  const id = newId();
  now = Math.max(now, lastCreated + 1);
  lastCreated = now;
  const row = { ...rec, id, v: 1, status: "pending", origin: "wrapup", model_drafted: true, created: now, expires: now + EXPIRY_DAYS * DAY_MS, tier: KINDS[rec.kind]?.tier ?? "C" };
  row.sv = 2;
  row.sig = signRecord(row, proposalScope(cwd));
  writeJson(fileOf(cwd, id), row);
  return row;
}

/** Where an applied proposal's signed undo record is kept. */
export const undoFile = (cwd, id) => path.join(sub(cwd, "undo"), `${String(id).replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
export const getProposal = (cwd, id) => readJson(fileOf(cwd, id));

export function updateProposal(cwd, id, patch) {
  const cur = getProposal(cwd, id);
  if (!cur) return null;
  const next = { ...cur, ...patch, updated_at: patch.updated_at ?? Date.now() };
  // A change to what apply acts on, what the user is shown, or the status is signed again (version 2). A record from before
  // version 2 stays as it is on a status change (its old signature never covered one) and is signed anew only when its
  // content is edited or it is explicitly re-reviewed (patch.sv = 2).
  const legacy = cur.sv === undefined;
  const content = Object.keys(patch).some((k) => SIGNED.includes(k) || SIGNED_MORE.includes(k));
  if (touchesSigned(patch) && (!legacy || content || patch.sv === 2)) {
    next.sv = 2;
    next.sig = signRecord(next, proposalScope(cwd));
  }
  writeJson(fileOf(cwd, id), next);
  return next;
}

/** Proposals, oldest first. `status`: one, or an array; `kind`: a kind list; `session`: one session. */
export function listProposals(cwd, { status = null, kinds = null, session = null } = {}) {
  const want = status ? new Set([].concat(status)) : null;
  return listJson(dir(cwd))
    .map((f) => readJson(f))
    .filter((p) => p && p.id && (!want || want.has(p.status)) && (!kinds || kinds.includes(p.kind)) && (!session || p.session === session))
    .sort((a, b) => (a.created ?? 0) - (b.created ?? 0));
}

export const pendingCount = (cwd) => listProposals(cwd, { status: "pending" }).length;
/** The waiting proposals that screened clean: the ones MAX_PENDING counts. */
export const unflaggedPendingCount = (cwd) => listProposals(cwd, { status: "pending" }).filter((p) => !p.flagged).length;
/** The waiting proposals that are flagged: capped by MAX_FLAGGED, apart from the rest. */
export const flaggedPendingCount = (cwd) => listProposals(cwd, { status: "pending" }).filter((p) => p.flagged).length;

/** A newer proposal for the same target and base replaces an older pending one (whatever its origin). */
export function supersedeOlder(cwd, fresh) {
  if (!fresh.target || KINDS[fresh.kind]?.noSupersede) return 0;
  let n = 0;
  for (const p of listProposals(cwd, { status: "pending" })) {
    if (p.id === fresh.id || p.target !== fresh.target || (p.base_sha256 ?? null) !== (fresh.base_sha256 ?? null)) continue;
    if (KINDS[p.kind]?.family !== KINDS[fresh.kind]?.family || KINDS[p.kind]?.noSupersede) continue;
    updateProposal(cwd, p.id, { status: "superseded", superseded_by: fresh.id });
    n++;
  }
  return n;
}

/** The same proposal waiting already (same kind, target and normalised text)? */
export function duplicateOfPending(cwd, rec) {
  const sig = signature(rec);
  return listProposals(cwd, { status: "pending" }).some((p) => signature(p) === sig);
}
export const proposalSignature = (p) => signature(p);
const signature = (p) => sha256([p.kind, p.target ?? "", normText(p.text ?? p.body ?? p.append ?? JSON.stringify(p.edits ?? "")), normText(p.title)].join("|"));

// Rejections ------------------------------------------------------------------------

export function isRejected(cwd, key) {
  const l = readJson(rejectedFile(cwd));
  return Array.isArray(l?.keys) && l.keys.some((k) => k.key === key);
}

export function recordRejected(cwd, key, { now = Date.now() } = {}) {
  const l = readJson(rejectedFile(cwd));
  const keys = Array.isArray(l?.keys) ? l.keys : [];
  if (!keys.some((k) => k.key === key)) keys.push({ key, at: now });
  writeJson(rejectedFile(cwd), { keys: keys.slice(-500) });
}

// Expiry and staleness ----------------------------------------------------------------

/**
 * Housekeeping on the queue: pending proposals past their expiry become expired, expired ones
 * past the restore window are removed, and a pending one whose target file changed since its
 * base becomes outdated (13 §6). `current(p)` → the target's current sha256, null when the
 * file is absent, undefined when the proposal has no base to check.
 * @returns {{expired:number, purged:number, outdated:number}}
 */
export function sweep(cwd, { now = Date.now(), current = () => undefined } = {}) {
  const out = { expired: 0, purged: 0, outdated: 0 };
  for (const p of listProposals(cwd)) {
    if (p.status === "pending") {
      if (now >= (p.expires ?? Infinity)) {
        updateProposal(cwd, p.id, { status: "expired", expired_at: now });
        out.expired++;
        continue;
      }
      const cur = current(p);
      if (cur !== undefined && cur !== (p.base_sha256 ?? null)) {
        updateProposal(cwd, p.id, { status: "outdated", outdated_at: now });
        out.outdated++;
      }
    } else if (p.status === "expired" && now - (p.expired_at ?? now) > RESTORE_DAYS * DAY_MS) {
      try {
        fs.rmSync(fileOf(cwd, p.id), { force: true });
      } catch {
        // gone
      }
      out.purged++;
    } else if (["superseded", "outdated", "rejected", "undone"].includes(p.status) && now - (p.updated_at ?? p.outdated_at ?? p.created ?? now) > 30 * DAY_MS) {
      try {
        fs.rmSync(fileOf(cwd, p.id), { force: true });
      } catch {
        // gone
      }
      out.purged++;
    }
  }
  return out;
}

/** Bring an expired proposal back for another 14 days (within the restore window). */
export function restore(cwd, id, { now = Date.now() } = {}) {
  const p = getProposal(cwd, id);
  if (!p || p.status !== "expired") return { ok: false, why: "it isn't an expired proposal" };
  if (now - (p.expired_at ?? 0) > RESTORE_DAYS * DAY_MS) return { ok: false, why: "it expired more than 7 days ago" };
  updateProposal(cwd, id, { status: "pending", expires: now + EXPIRY_DAYS * DAY_MS, expired_at: null });
  return { ok: true };
}
