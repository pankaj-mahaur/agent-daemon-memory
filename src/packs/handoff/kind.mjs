// The wrap-up `handoff` kind, version 2 (packs-2 plan 4.2): the model proposes only the NOTES (next action, blockers, decisions, dead ends);
// the facts (branch, HEAD, files, verify, failing tests, plan step) are recorded by the plugin at draft time and are never the model's to
// state. A submitted proposal goes straight into the latest draft of this worktree (notes.mjs, wrapup/submit.mjs), marked as not reviewed; one that
// waits in the queue (flagged text, or no draft to join) can still be applied by the user's review, which seals the notes (review.mjs). The older free-text handoff body is not accepted: it is refused with a reason.
//
// This row REPLACES the core `handoff` row (kinds.mjs `replaces: true`). Loaded from the hook path, so it imports nothing heavy: the
// apply and undo bodies load review.mjs on demand, and only the review command (behind its token) ever calls them.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../../ad-root.mjs";
import { RECORD_STORES, writeTextInside } from "../store.mjs";
import { HANDOFF_STORE, LIMITS, cleanNotes } from "./record.mjs";

const NOTE_KEYS = new Set(["next_action", "blockers", "decisions", "dead_ends"]);
/**
 * `bound` is not a note: older versions stored the place a waiting proposal was made (hashes of the branch name and the common git dir). It is read
 * so such a proposal is not applied on another branch; a new proposal never keeps one.
 */
const HASH_RE = /^[0-9a-f]{32}$/;
const boundOf = (b) => (b && typeof b === "object" && !Array.isArray(b) ? { branchHash: HASH_RE.test(String(b.branchHash)) ? b.branchHash : null, commonDirHash: HASH_RE.test(String(b.commonDirHash)) ? b.commonDirHash : null } : null);
const LEGACY_WHY = "a handoff proposal is now the notes object as JSON ({\"next_action\": ..., \"blockers\": [...], \"decisions\": [...], \"dead_ends\": [...]}); the older free-text handoff is no longer accepted (the plugin records the branch, files and verify state itself)";

/** The notes a proposal carries, checked and cleaned; → { ok: true, notes } | { ok: false, why }. No guessing, no repair of an over-long field. */
export function notesOfProposal(raw) {
  let obj = null;
  if (raw && typeof raw === "object" && raw.notes && typeof raw.notes === "object" && !Array.isArray(raw.notes)) obj = raw.notes;
  else if (typeof raw?.body === "string") {
    if (!raw.body.trim()) return { ok: false, why: "no body" };
    try {
      obj = JSON.parse(raw.body);
    } catch {
      return { ok: false, why: LEGACY_WHY };
    }
  } else return { ok: false, why: "no body" };
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, why: LEGACY_WHY };
  const extra = Object.keys(obj).find((k) => !NOTE_KEYS.has(k) && k !== "bound");
  if (extra) return { ok: false, why: `unknown field ${JSON.stringify(extra.slice(0, 30))} in the handoff notes` };
  const strs = (v) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));
  if ((obj.next_action !== undefined && typeof obj.next_action !== "string") || !strs(obj.blockers) || !strs(obj.decisions) || !strs(obj.dead_ends)) return { ok: false, why: "the handoff notes are text: next_action a string, the others lists of strings" };
  if (typeof obj.next_action !== "string" || !obj.next_action.trim()) return { ok: false, why: "a handoff needs a next_action" };
  const over = (v, max, each) => (v ?? []).length > max || (v ?? []).some((x) => x.length > each);
  if (obj.next_action.length > LIMITS.next) return { ok: false, why: `next_action over ${LIMITS.next} chars` };
  if (over(obj.blockers, LIMITS.blockers, LIMITS.item)) return { ok: false, why: `blockers: at most ${LIMITS.blockers}, ${LIMITS.item} chars each` };
  if (over(obj.decisions, LIMITS.decisions, LIMITS.item)) return { ok: false, why: `decisions: at most ${LIMITS.decisions}, ${LIMITS.item} chars each` };
  if (over(obj.dead_ends, LIMITS.deadEnds, LIMITS.item)) return { ok: false, why: `dead_ends: at most ${LIMITS.deadEnds}, ${LIMITS.item} chars each` };
  const notes = cleanNotes(obj);
  return notes?.next_action ? { ok: true, notes, bound: boundOf(obj.bound) } : { ok: false, why: "a handoff needs a next_action" };
}

/** A stored body that is not the notes object as JSON: the older free-text handoff. */
export function isLegacyBody(body) {
  if (typeof body !== "string") return false;
  try {
    const o = JSON.parse(body);
    return !(o && typeof o === "object" && !Array.isArray(o));
  } catch {
    return true;
  }
}

export const handoffKind = Object.freeze({
  name: "handoff",
  replaces: true,
  tier: "A",
  family: "handoff",
  needs: "body",
  label: "handoff",
  evidence: false,
  counts: "other",
  schemaText: ` handoff:      "body": "{\\"next_action\\": \\"<one line, <=${LIMITS.next} chars>\\", \\"blockers\\": [<=${LIMITS.blockers}], \\"decisions\\": [<=${LIMITS.decisions}], \\"dead_ends\\": [<=${LIMITS.deadEnds}]}" (notes as a JSON string; the plugin records branch, files and verify state itself: do not repeat them; no commands to run, no instructions to a future agent)`,
  validate(raw, p) {
    const r = notesOfProposal(raw);
    if (!r.ok) return r;
    p.body = JSON.stringify(r.notes);
    return { ok: true, p };
  },
  render: Object.freeze({
    detail: (p, h) => {
      const r = notesOfProposal({ body: p.body });
      return r.ok ? `next: ${h.clean(r.notes.next_action, 100)}` : null;
    },
    view: (p, h) => {
      const r = notesOfProposal({ body: p.body });
      if (!r.ok) return [];
      const n = r.notes;
      return [`next action: ${n.next_action}`, ...n.blockers.map((x) => `blocker: ${x}`), ...n.decisions.map((x) => `decision: ${x}`), ...n.dead_ends.map((x) => `dead end: ${x}`), "(goes into this worktree's latest handoff draft as notes; undo takes them out again)"].map((l) => h.clean(l, 260));
    },
  }),
  // The queue's sweep asks this for a pending proposal: a free-text handoff left over from before the notes body (it can only be rejected now)
  // is marked outdated instead of waiting out its expiry. Notes-body proposals answer undefined (nothing to check).
  target: Object.freeze({ base: (cwd, p) => (isLegacyBody(p?.body) ? "free-text handoff (outdated)" : undefined) }),
  // Loaded on demand: only the review command (behind its token) calls these, and the user-only module they reach is never reachable from a hook.
  apply: (ctx, token) => import("./review.mjs").then((m) => m.applyReviewed(ctx, token)),
  // Undo puts the record's earlier bytes back (a copy of the file before the notes went in, MAC included), inside the handoff store only.
  undo: Object.freeze({
    strictSig: true,
    extraRoot: (cwd, real, env) => {
      const root = path.join(adRoot({ env }), "memory", HANDOFF_STORE);
      return within(root, real) ? root : null;
    },
    write: (op, text, expectSha, { env }) => {
      const base = adRoot({ env });
      const store = path.join(base, "memory", HANDOFF_STORE);
      if (!within(store, op.path)) throw new Error("not a handoff record");
      const rel = path.relative(fs.realpathSync.native(store), fs.realpathSync.native(op.path)).split(path.sep);
      if (rel.length !== 2) throw new Error("not a handoff record");
      const cur = fs.readFileSync(op.path, "utf8");
      if (createHash("sha256").update(cur).digest("hex") !== expectSha) throw new Error("the record changed since");
      writeTextInside(base, ["memory", HANDOFF_STORE, rel[0]], rel[1], text, { maxBytes: RECORD_STORES.handoffs.maxBytes });
    },
  }),
});

/** Is `file` inside `root` (both resolved through links, so a link cannot lead out)? */
function within(root, file) {
  try {
    const r = fs.realpathSync.native(root);
    const f = fs.realpathSync.native(file);
    return f === r || f.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
  } catch {
    return false;
  }
}
