// Which Stop steps have a block pending in a session (shared, on disk). Stop steps can run in
// more than one process (the plugin's dispatcher and another install's), so "the first block wins"
// in one list isn't enough: a step that blocks writes its name here, a step that lets the turn
// end clears it, and a step that must not block in the same turn (the wrap-up) asks first. A
// record older than ten minutes is stale and ignored.
//
// hooks/stop-steps.mjs writes and clears for every step it runs. A step that runs outside that
// list (verification in its own process) calls markStopBlock / clearStopBlock itself.
// Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { adRoot } from "../ad-root.mjs";

export const STALE_MS = 10 * 60_000;
const file = (session) => path.join(adRoot(), "state", "stop-blocks", `${createHash("sha256").update(String(session)).digest("hex").slice(0, 32)}.json`);

function read(session) {
  try {
    const j = JSON.parse(fs.readFileSync(file(session), "utf8"));
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
}

function write(session, state) {
  try {
    const f = file(session);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(tmp, f);
  } catch {
    // best effort: a missing record only means the wrap-up can't see another step's block
  }
}

/** This step blocked this session's turn. */
export function markStopBlock(session, step, now = Date.now()) {
  if (!session) return;
  write(session, { ...read(session), [step]: now });
}

/** This step let the turn end. */
export function clearStopBlock(session, step) {
  if (!session) return;
  const s = read(session);
  if (!(step in s)) return;
  delete s[step];
  write(session, s);
}

/** Does a step other than `except` have a recent block pending in this session? */
export function otherBlockPending(session, except, now = Date.now()) {
  if (!session) return false;
  return Object.entries(read(session)).some(([step, at]) => step !== except && Number.isFinite(at) && now - at < STALE_MS);
}
