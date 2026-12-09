// Does a plan carry the user's approval? (plugin-packs-2 plan, 4.1 and 5.1)
//
// The approval is a user-seal record (purpose "plan-approve") inside the plan: {plan, project, hash, session, by: "user", at, mac}. This module
// only READS it (verifySealed): the one module that makes one is plan/approve-hook.mjs, behind the user's typed line. A plan counts as
// approved only when all of these hold, each recomputed here and none taken from the record's own say-so:
//   the seal verifies with this install's user key for the purpose "plan-approve"      (a forged or copied approval does not)
//   the approval names this plan id and this project                                  (an approval of another plan does not)
//   the approval's hash is the hash of the plan's CURRENT hashed fields                (an amend of title, goal, files, checklist texts or acceptance voids it)
//
// States: "none" (never approved), "approved", "void" (a genuine approval of an earlier version of the plan), "forged" (an approval
// that does not verify: reads as no approval at all, and is said so).

import { SEAL_PURPOSE, verifySealed } from "../../security/user-seal.mjs";
import { hashOf } from "./model.mjs";

/** → { state: "none"|"approved"|"void"|"forged", approval, hash } */
export function approvalState(record, { root, project } = {}) {
  const hash = hashOf(record ?? {});
  const a = record?.approval;
  if (!a || typeof a !== "object") return { state: "none", approval: null, hash };
  if (!verifySealed(a, SEAL_PURPOSE.planApprove, { root })) return { state: "forged", approval: null, hash };
  const ours = a.plan === record.id && a.project === project && a.by === "user" && typeof a.session === "string";
  if (!ours || a.hash !== hash) return { state: "void", approval: a, hash };
  return { state: "approved", approval: a, hash };
}

export const isApproved = (record, o) => approvalState(record, o).state === "approved";
