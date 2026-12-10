// The user-only half of the handoff upgrade (packs-2 plan 3.1, 4.2): applying an accepted `handoff` proposal puts its notes into the latest
// draft of this worktree and seals them with the user's signer (purpose `handoff-reviewed`). This is one of the modules listed as user-only
// in test/packs-seal-callers.test.mjs: nothing on the agent side (MCP server, hook steps, the store) imports it. It runs only from the wrap-up
// review command behind a review token, and it refuses when the process is the agent's own shell.

import fs from "node:fs";
import { createHash } from "node:crypto";
import { adRoot } from "../../ad-root.mjs";
import { agentShell } from "../../memory/gate-env.mjs";
import { isReviewToken } from "../../memory/review-service.mjs";
import { SEAL_PURPOSE, sealRecord } from "../../security/user-seal.mjs";
import { RECORD_STORES, StoreRefusal, readTextInside, writeRecord } from "../store.mjs";
import { HANDOFF_STORE, cleanNotes, hashOf, latestAcross, notesHash, projectKeysFor, recordName, repoKeyOf } from "./record.mjs";
import { identityOf } from "./identity.mjs";
import { boundVerifies, notesOfProposal } from "./kind.mjs";
import { recordPath } from "../store.mjs";

const sha256 = (t) => createHash("sha256").update(t).digest("hex");

/** The `apply` slot of the handoff kind. → { ok, text, ops } | { ok: false, why } */
export async function applyReviewed({ cwd, p, env = process.env, now = Date.now() }, token) {
  if (!isReviewToken(token)) return { ok: false, why: "applying a handoff needs the review command, in your own terminal" };
  if (agentShell(env)) return { ok: false, why: "applying a handoff is the user's own step: it is not done from the agent's shell" };
  const n = notesOfProposal({ body: p.body });
  if (!n.ok) return { ok: false, why: n.why };
  const root = adRoot({ env });
  const id = identityOf(cwd, { env });
  if (!id) return { ok: false, why: "this folder is not in a git repository, so there is no handoff to add notes to" };
  if (n.bound && !boundVerifies(n.bound, env)) return { ok: false, why: "the place this proposal says it was made does not carry the plugin's seal: reject it" };
  // A proposal made by handoff_propose names the branch and repository it was made on (hashes): notes written on one branch do not go into another's draft.
  // Strict, null included: a proposal made on a detached HEAD (no branch name, a null hash) is bound to "no branch", so it is not accepted on a branch, and the other way round.
  if (n.bound && n.bound.commonDirHash !== hashOf(id.commonDir)) return { ok: false, why: "this proposal was made in another repository or worktree than this one: reject it, or accept it where it was made" };
  if (n.bound && n.bound.branchHash !== hashOf(id.branch)) return { ok: false, why: "this proposal was made on another branch than the one checked out now: check that branch out to accept it, or reject it" };
  const key = repoKeyOf(id);
  const latest = latestAcross(root, await projectKeysFor(cwd, { env }), key, { now });
  if (!latest.ok) {
    return { ok: false, why: latest.reason === "absent" ? "no handoff draft is recorded for this worktree and branch yet (one is written when a session ends, or by the handoff command's save): run that first, then accept this again" : `the latest handoff ${latest.text}` };
  }
  const rec = latest.rec;
  const projectKey = latest.projectKey;
  const name = recordName(key, rec.id);
  const file = recordPath(root, HANDOFF_STORE, projectKey, name);
  const beforeRead = readTextInside(root, ["memory", HANDOFF_STORE, projectKey], `${name}.json`, { maxBytes: RECORD_STORES.handoffs.maxBytes });
  if (!beforeRead.ok) return { ok: false, why: "the draft could not be read again" };
  const notes = cleanNotes(n.notes);
  let review;
  try {
    review = sealRecord({ id: rec.id, notesHash: notesHash(notes), at: now }, SEAL_PURPOSE.handoffReviewed, { root });
  } catch {
    return { ok: false, why: "no signing key in ad's folder: run setup in your own terminal first" };
  }
  const next = { ...rec, notes, review };
  delete next.mac;
  try {
    writeRecord(root, HANDOFF_STORE, projectKey, name, next);
  } catch (e) {
    return { ok: false, why: e instanceof StoreRefusal ? `couldn't write it (${e.reason})` : "couldn't write it" };
  }
  const afterText = fs.readFileSync(file, "utf8");
  return { ok: true, text: "Added the notes to this worktree's latest handoff (sealed as reviewed by you).", ops: [{ type: "modify", path: file, before: beforeRead.text, after: sha256(afterText), display: "handoff notes" }] };
}
