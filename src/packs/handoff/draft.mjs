// The draft writer (packs-2 plan 4.2, decision D1): facts only, no model text, never a prompt for the user. Called by the Stop row (an `after`
// step: it runs even when an earlier row blocked and it cannot block), the PreCompact row, `wrapup_brief`, and the typed / CLI `handoff save`.
// SessionEnd only stamps `endedAt` (no git there).
//
// A draft is written when the tree fingerprint (or the verify result) changed since the last draft of this worktree and branch, or there is
// none. The record is written whole to a temp file and renamed, so a kill leaves the previous draft. Never throws.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../../ad-root.mjs";
import { captureFacts } from "./capture.mjs";
import { buildRecord, latestAcross, projectKeysFor, readNamed, repoKeyOf, saveRecord, HANDOFF_STORE } from "./record.mjs";
import { writeRecord } from "../store.mjs";

const hostOf = (h) => (h === "claude" || h === "codex" ? h : "other");
const sessionHash = (s) => createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 24);

/** Where the Stop step leaves "this session's draft is <project>/<name>", for the SessionEnd stamp (files only). */
const pointerPath = (root, session) => path.join(root, "state", "packs", "handoff-last", `${sessionHash(session)}.json`);

const same = (prev, f) =>
  !!prev && prev.head === f.head && prev.dirtyHash === f.dirtyHash && (prev.verify?.verdict ?? null) === (f.verify?.verdict ?? null) && (prev.verify?.at ?? null) === (f.verify?.at ?? null) && (prev.failCount ?? 0) === (f.failCount ?? 0);

/**
 * @param {{ cwd: string, session?: string|null, host?: string|null, source: "stop"|"precompact"|"brief"|"typed", env?: object, now?: number,
 *           deadline?: number, root?: string, projectKey?: string, force?: boolean, auto?: boolean }} o
 *   auto: an automatic draft (Stop, PreCompact, brief): honours handoff.draft=off. A typed or CLI save is the user's own request: it only needs packs.enabled.
 * @returns {Promise<{ ok: true, name: string, rec: object, skipped?: boolean } | { ok: false, why: string }>}
 */
export async function writeDraft(o) {
  try {
    const env = o.env ?? process.env;
    const now = o.now ?? Date.now();
    const { packSetting } = await import("../settings.mjs");
    if (packSetting("packs.enabled", { env }) === "off") return { ok: false, why: "the packs are switched off (packs.enabled=off)" };
    if (o.auto !== false && o.source !== "typed" && packSetting("handoff.draft", { env }) === "off") return { ok: false, why: "handoff.draft is off" };
    const got = await captureFacts({ cwd: o.cwd, session: o.session ?? null, env, deadline: o.deadline, changed: o.source !== "stop" });
    if (!got) return { ok: false, why: "not in a git repository, or git had no time left" };
    const root = o.root ?? adRoot({ env });
    const keys = o.projectKey ? [o.projectKey] : await projectKeysFor(o.cwd, { env });
    const projectKey = keys[0];
    const key = repoKeyOf({ commonDir: got.dirs.commonDir, worktree: got.dirs.worktree, branch: got.facts.branch });
    const prev = latestAcross(root, keys, key, { now });
    if (!o.force && prev.ok && same(prev.rec.facts, got.facts)) {
      leavePointer(root, o.session, prev.projectKey, key, prev.name);
      return { ok: true, skipped: true, name: prev.name, rec: prev.rec };
    }
    const rec = buildRecord({ session: o.session ?? null, host: hostOf(o.host), source: o.source, facts: got.facts, now, pinned: false });
    const { name } = saveRecord(root, projectKey, key, rec, { now });
    leavePointer(root, o.session, projectKey, key, name);
    return { ok: true, name, rec, key, projectKey };
  } catch (e) {
    return { ok: false, why: String(e?.reason ?? e?.message ?? e).slice(0, 160) };
  }
}

function leavePointer(root, session, projectKey, key, name) {
  if (!session) return;
  try {
    const file = pointerPath(root, session);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ projectKey, key, name }) + "\n", { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
    // the SessionEnd stamp is a nicety: a missing pointer means no endedAt
  }
}

/** SessionEnd: stamp `endedAt` on this session's draft. Files only, no git; skipped when there is no pointer or the record does not verify. */
export function stampEnded({ session, env = process.env, now = Date.now(), root: givenRoot }) {
  try {
    if (!session) return false;
    const root = givenRoot ?? adRoot({ env });
    const p = JSON.parse(fs.readFileSync(pointerPath(root, session), "utf8"));
    const r = readNamed(root, p.projectKey, p.name);
    if (!r.ok || r.rec.notes || r.rec.endedAt) return false; // reviewed notes are sealed to their record: leave it as it is
    const next = { ...r.rec, endedAt: now };
    delete next.mac;
    writeRecord(root, HANDOFF_STORE, p.projectKey, p.name, next);
    fs.rmSync(pointerPath(root, session), { force: true });
    return true;
  } catch {
    return false;
  }
}

/** Pin or unpin the latest record of this worktree and branch. → { ok, why? } */
export async function setPinned({ cwd, pinned, env = process.env, now = Date.now(), root: givenRoot, projectKey: givenKey, maxPinned = 3 }) {
  try {
    const { identityOf } = await import("./identity.mjs");
    const id = identityOf(cwd, { env, remainingMs: 2000 });
    if (!id) return { ok: false, why: "not in a git repository" };
    const root = givenRoot ?? adRoot({ env });
    const latest = latestAcross(root, givenKey ? [givenKey] : await projectKeysFor(cwd, { env }), id.key, { now });
    const projectKey = latest.projectKey;
    if (!latest.ok) return { ok: false, why: latest.reason === "absent" ? "no handoff is recorded for this worktree and branch" : latest.text };
    if (pinned) {
      const { listRecords } = await import("../store.mjs");
      let n = 0;
      for (const name of listRecords(root, HANDOFF_STORE, projectKey)) {
        const r = readNamed(root, projectKey, name);
        if (r.ok && r.rec.pinned === true && name !== latest.name) n++;
      }
      if (n >= maxPinned) return { ok: false, why: `at most ${maxPinned} handoffs can be pinned: unpin one first` };
    }
    const next = { ...latest.rec, pinned: pinned === true };
    delete next.mac;
    writeRecord(root, HANDOFF_STORE, projectKey, latest.name, next);
    return { ok: true, name: latest.name };
  } catch (e) {
    return { ok: false, why: String(e?.message ?? e).slice(0, 160) };
  }
}
