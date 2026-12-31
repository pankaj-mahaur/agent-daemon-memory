// Collecting a draft's facts (packs-2 plan 4.2): git (four calls on the caller's deadline), the last verify run of this session, and the
// changed files since the session began. Deterministic: no model, no network, nothing the repository can make run (git-facts uses git-safe).
// Everything fails soft: a fact that cannot be had is left out of the record, and a folder that is not a repository gives null.
//
// Failing test NAMES are not in verify's stored state (it keeps counts and scrubbed commands, never output), so a draft records the count
// (`failCount`) and the names only when a caller supplies them.

import fs from "node:fs";
import path from "node:path";
import { nameStatus, remoteHost, repoDirs, snapshotAsync } from "../git-facts.mjs";

const VERDICT = { pass: "green", fail: "red" };
const MAX_EVIDENCE_BYTES = 256 * 1024;
/** Less than this left of the caller's deadline and the verify facts are skipped (they read files; the draft is worth more than they are). */
export const VERIFY_MIN_LEFT_MS = 100;

/** The newest verify evidence file of this session, or null. */
async function newestEvidence(cwd, session, env) {
  try {
    const { evidenceDir } = await import("../../verify/evidence.mjs");
    const dir = evidenceDir(cwd, { env });
    const names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort().reverse().slice(0, 8);
    for (const n of names) {
      const file = path.join(dir, n);
      if (fs.statSync(file).size > MAX_EVIDENCE_BYTES) continue; // a file that large is not verify's: it is not read
      const j = JSON.parse(fs.readFileSync(file, "utf8"));
      if (j?.session && String(j.session) === String(session)) return j;
    }
  } catch {
    // no evidence: no verify facts
  }
  return null;
}

/** The last verify run of this session as { verify, failCount }, or { verify: null, failCount: 0 }. A command is named only when verify recorded it. */
export async function verifyFacts(cwd, session, env, { deadline } = {}) {
  const none = { verify: null, failCount: 0 };
  if (!session) return none;
  if (Number.isFinite(deadline) && deadline - Date.now() < VERIFY_MIN_LEFT_MS) return none;
  try {
    const { getRunState } = await import("../../verify/state.mjs");
    const st = getRunState(cwd, session, { env });
    if (!st || typeof st.verdict !== "string") return none;
    const ev = await newestEvidence(cwd, session, env);
    const results = Array.isArray(ev?.results) ? ev.results : [];
    const bad = results.find((r) => r.status === "fail" || r.status === "timeout" || r.status === "error");
    const pick = bad ?? results.find((r) => r.technique === "unit-tests") ?? results[0];
    const cmd = Array.isArray(pick?.commands) ? pick.commands[0] : null;
    const failCount = results.reduce((n, r) => n + (r?.counts?.failed | 0), 0);
    return {
      verify: { verdict: VERDICT[st.verdict] ?? st.verdict, cmd: typeof cmd === "string" ? cmd : null, cwd: st.worktreeOf ?? null, treeHash: typeof st.tree === "string" && /^[0-9a-f]{40,64}$/.test(st.tree) ? st.tree : null, at: st.at },
      failCount,
    };
  } catch {
    return none;
  }
}

/** The open plan's next step for this session (packs/plan), or null: { id, index (1-based), total, text }. */
async function planStepFact(cwd, session, env) {
  try {
    const [{ adRoot }, { packProjectKey }, S, { progress }] = await Promise.all([import("../../ad-root.mjs"), import("../project-key.mjs"), import("../plan/store.mjs"), import("../plan/model.mjs")]);
    const project = packProjectKey(cwd, { create: false, env });
    const rec = project ? S.currentPlan(adRoot({ env }), project, session, { adopt: false })?.record : null;
    if (!rec || S.isComplete(rec)) return null;
    const i = (rec.checklist ?? []).findIndex((c) => c.done !== true);
    return i < 0 ? null : { id: rec.id, index: i + 1, total: progress(rec).total, text: rec.checklist[i].text ?? null };
  } catch {
    return null; // no plan pack here, or its state can't be read
  }
}

/**
 * The facts of the checkout now. `deadline` is epoch ms. `changed`: also list the files changed since the session began (one more git call;
 * not at Stop). → { facts, dirs } or null when `cwd` is not in a git repository (or git has no time).
 */
export async function captureFacts({ cwd, session = null, env = process.env, deadline, changed = false }) {
  // A git-safe call may take up to about twice its budget (it reads the repository's config, then runs the command, each on what is left), so each
  // step is given half of the time that remains: the capture ends inside the caller's deadline even when every git call is slow.
  const end = Number.isFinite(deadline) ? deadline - 150 : Date.now() + 1500; // (150 ms is the write and the exit)
  const opts = () => ({ deadline: Date.now() + Math.max(0, (end - Date.now()) / 2), env });
  const dirs = repoDirs(cwd, opts());
  const snap = dirs ? await snapshotAsync(cwd, opts()) : null;
  if (!dirs || !snap) return null;
  const v = await verifyFacts(cwd, session, env, { deadline: end });
  let changedFiles = [];
  if (changed && snap.head) {
    try {
      const { readSession } = await import("../../wrapup/state.mjs");
      const start = readSession(cwd, String(session))?.head;
      if (start && start !== snap.head) changedFiles = (nameStatus(cwd, { ...opts(), from: start, to: snap.head }) ?? []).map((r) => r.path);
    } catch {
      changedFiles = [];
    }
  }
  const facts = {
    head: snap.head,
    branch: snap.branch,
    dirtyHash: snap.hash,
    fileCount: snap.files.length,
    dirtyFiles: snap.files.map((f) => f.path),
    changedFiles,
    remote_host: remoteHost(cwd, opts()),
    worktree: dirs.worktree,
    commonDir: dirs.commonDir,
    verify: v.verify,
    failCount: v.failCount,
    failing: [], // the verify state keeps counts, no test names
    planStep: await planStepFact(cwd, session, env),
  };
  return { facts, dirs };
}
