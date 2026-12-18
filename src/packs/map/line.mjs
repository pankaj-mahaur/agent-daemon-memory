// The map's session-start line (plugin-packs-2 plan 3.5, decision D11): one registry `sessionLines` hook, slot "map".
//
//   accepted map   `map: 5 sections (modules, entry-points, ...), accepted 3d ago; map_get`   numbers and the fixed section ids only; when the files a
//                  section's anchors cover changed since the index was built (drift.mjs), `; may be stale: modules, flows` before `map_get`
//   no map yet     one hint per repo, once: `no project map yet: /agent-daemon-memory:map init writes one`   (the commit marker keeps it to once)
//   anything else  nothing. A map the user has not accepted, or that changed since, is not injected: it is repo text. Its state is in
//                  `packs status`, doctor and `map_get`, where the user is told to run `packs map accept`; it is not repeated at every start.
//
// The group skips the map line when a handoff line is present, and drops it on `clear`, `compact` and with `map.inject=off` (session-group.mjs).
// Fail-open: anything that throws adds nothing. Read-only apart from the hint's once-marker, which `commit` writes when the line went out.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { walkInside } from "../store.mjs";
import { mapInvocation } from "./names.mjs";
import { findAdoptable, readMapDoc } from "./doc.mjs";
import { SECTION_IDS, parseMap } from "./sections.mjs";
import { mapTrust } from "./trust.mjs";
import { checkDrift, staleIds } from "./drift.mjs";

const LINE_FULL_MAX = 190; // the group clips a full line at 200 (session-group.mjs LINE_MAX)

const HINT_DIR = ["state", "packs", "map-hint"];

const hintKey = (cwd) => {
  let real = path.resolve(cwd);
  try {
    real = fs.realpathSync.native(real);
  } catch {
    // an unreadable folder: the plain path
  }
  return crypto.createHash("sha256").update(real).digest("hex").slice(0, 24);
};

/** A repository's top folder (a real one: `.git` with a HEAD, or the gitlink file of a worktree): the hint is per repo, and a folder that is no repository gets none. */
const isRepoFolder = (cwd) => {
  try {
    if (typeof cwd !== "string" || !cwd) return false;
    const g = path.join(cwd, ".git");
    const st = fs.statSync(g);
    return st.isFile() || (st.isDirectory() && fs.existsSync(path.join(g, "HEAD")));
  } catch {
    return false;
  }
};

/** Was the first-run hint shown for this folder before? */
export function hintShown(root, cwd) {
  try {
    const dir = walkInside(root, HINT_DIR);
    return Boolean(dir) && fs.existsSync(path.join(dir, hintKey(cwd)));
  } catch {
    return true; // a marker folder we cannot read is not a reason to nag
  }
}

function markHint(root, cwd) {
  try {
    const dir = walkInside(root, HINT_DIR, { create: true });
    fs.writeFileSync(path.join(dir, hintKey(cwd)), "", { flag: "wx", mode: 0o600 });
  } catch {
    // an existing marker, or no folder: nothing to do
  }
}

const ago = (iso, now) => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const h = Math.max(0, Math.floor((now - t) / 3_600_000));
  return h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};

/** ctx = { cwd, source, host, sessionId, env, now }  → { full, short, pointer? , commit? } or null */
export async function mapSessionLine(ctx) {
  const env = ctx.env ?? process.env;
  const root = adRoot({ env });
  const now = ctx.now ?? Date.now();
  const doc = readMapDoc(ctx.cwd);
  const parsed = doc.ok ? parseMap(doc.text) : null;
  const isMap = Boolean(parsed && parsed.sections.length);
  if (doc.ok && isMap) {
    const project = packProjectKey(ctx.cwd, { create: false, env });
    const trust = mapTrust({ root, project, doc });
    if (trust.state !== "accepted") return null;
    const ids = [...new Set(parsed.sections.map((s) => s.id).filter((id) => SECTION_IDS.includes(id)))];
    if (!ids.length) return null;
    const when = trust.acceptedAt ? ago(trust.acceptedAt, now) : null;
    // "may be stale": only a computed fact (blob ids), and only when HEAD moved since the index was built (one more git call, inside the group's deadline)
    const stale = staleIds(checkDrift({ cwd: ctx.cwd, env, root, project, doc, ...(Number.isFinite(ctx.deadline) ? { deadline: ctx.deadline } : { remainingMs: 700 }), skipIfSameHead: true }));
    const staleFull = stale.length ? `; may be stale: ${stale.join(", ")}` : "";
    const full = `map: ${ids.length} section${ids.length === 1 ? "" : "s"} (${ids.join(", ")})${when ? `, accepted ${when}` : ""}${staleFull}; map_get`;
    return { full: full.length <= LINE_FULL_MAX ? full : `map: ${ids.length} section${ids.length === 1 ? "" : "s"}${when ? `, accepted ${when}` : ""}${stale.length ? `; ${stale.length} may be stale` : ""}; map_get`, short: `map: ${ids.length} section${ids.length === 1 ? "" : "s"}${stale.length ? "; may be stale" : ""}; map_get` };
  }
  // No map: the hint, once per repo, and only when the doc is simply not there (a link or an oversize file is not "no map yet").
  if (!doc.ok && doc.reason !== "absent") return null;
  if (!isRepoFolder(ctx.cwd) || hintShown(root, ctx.cwd)) return null;
  const typed = mapInvocation(ctx.host);
  const adoptable = findAdoptable(ctx.cwd);
  const full = adoptable ? `no project map yet: ${typed} adopt turns ${adoptable.rel} into one` : `no project map yet: ${typed} init writes one`;
  // (a `compact` start shows only a pointer, not the hint: it must not use the hint up)
  return { full, short: `no project map: ${typed} init`, pointer: "map_get", ...(ctx.source === "compact" ? {} : { commit: () => markHint(root, ctx.cwd) }) };
}

/** Cheap and read-only: could this folder have a map line at all? A doc, or a hint not shown yet. */
export async function mapMayHaveLine(ctx) {
  const env = ctx.env ?? process.env;
  const d = readMapDoc(ctx.cwd);
  if (d.ok) return true;
  return d.reason === "absent" && isRepoFolder(ctx.cwd) && !hintShown(adRoot({ env }), ctx.cwd);
}
