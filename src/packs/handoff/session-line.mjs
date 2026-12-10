// The handoff's line in the session-start pack group (packs/session-group.mjs `sessionLines`). Loaded on demand, so a start with the pack
// off or no record costs the registry only. Fail-open: a throw adds nothing (the group's collect() catches it too).

import { adRoot } from "../../ad-root.mjs";
import { identityOf } from "./identity.mjs";
import { latestAcross, projectKeysFor } from "./record.mjs";
import { driftOf } from "./drift.mjs";
import { hiddenByDrift } from "./expiry.mjs";
import { sessionLine } from "./render.mjs";

/** ctx = { cwd, source, host, sessionId, env, now, deadline } → { full, short, fresh, pointer } | null */
export async function handoffLine(ctx) {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? Date.now();
  const id = identityOf(ctx.cwd, { env, deadline: ctx.deadline });
  if (!id) return null;
  // `root` and `projectKey` are passed by tests only (a hook asks for neither): the ad root and this folder's project key are looked up.
  const root = ctx.root ?? adRoot({ env });
  const keys = ctx.projectKey ? [ctx.projectKey] : await projectKeysFor(ctx.cwd, { env });
  // Session start only reads: the drift check comes first and gets the whole deadline. Cleanup (the cap, expiry, a branch that is gone) happens when
  // a draft is written, never here: a store of many records must not eat the 700 ms.
  const latest = latestAcross(root, keys, id.key, { now });
  if (!latest.ok) return null; // absent, or refused (packs status counts a record that fails its check)
  const drift = driftOf(latest.rec, ctx.cwd, { env, deadline: ctx.deadline });
  if (hiddenByDrift(latest.rec, drift, now)) return null;
  return sessionLine(latest.rec, drift, now);
}
