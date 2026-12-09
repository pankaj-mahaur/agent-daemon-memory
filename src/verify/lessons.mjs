// Evidence -> lessons. When the same check fails for the same reason in two or more
// verify runs ("tests need the database up", "lint config missing"), that is worth
// remembering: it is offered as a learning for the user to review. Never accepted here.
//
//   findRecurring(runs)                 -> [{ technique, stack, cause, runs, lastAt }]
//   lessonFor(candidate)                -> { text, evidence } | null
//   offerLessons({ cwd, env, ... })     -> { offered, known, refused, skipped }
//
// What a lesson can say is fixed by construction (plan D10):
//   - the evidence records a reason *code* from causes.mjs, never the output's words;
//   - the text is a template over a technique label, a project-relative folder and that
//     code's fixed sentence: no output, no command line, no absolute path;
//   - the finished text is scrubbed (secret-patterns.mjs): if scrubbing would change it, or
//     a secret is still found, nothing is offered;
//   - it goes through the same review-gated path as an agent's note (memory/capture.mjs):
//     stored pending, shown as unreviewed, active only after the user accepts it in their own
//     terminal. A row that comes back active is removed again.

import fs from "node:fs";
import path from "node:path";
import { findSecrets, redactSecrets } from "../security/secret-patterns.mjs";
import { CAUSES, isCause } from "./causes.mjs";
import { evidenceDir } from "./evidence.mjs";
import { STATE_FORMAT, readableState, verifyDir, writePrivate } from "./state.mjs";

export const LESSON_MIN_RUNS = 2;
export const MAX_OFFERS_PER_RUN = 3;
export const OFFER_COOLDOWN_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const LABELS = Object.freeze({ "unit-tests": "Unit tests", syntax: "Syntax check", typecheck: "Type check", lint: "Lint", build: "Build", static: "Static analysis" });
// A folder inside the project: relative, "/"-separated, no "..", no drive or root.
const SAFE_STACK = /^(?:\.|[A-Za-z0-9_@][A-Za-z0-9._@-]*(?:\/[A-Za-z0-9_@][A-Za-z0-9._@-]*)*)$/;
const safeStack = (s) => (typeof s === "string" && s.length <= 80 && SAFE_STACK.test(s) ? s : null);

/** The verify runs on file for this project, oldest first: [{ at, results }]. Recorder files are not runs of the engine. */
export function readRuns(cwd, opts = {}) {
  const dir = evidenceDir(cwd, opts);
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const runs = [];
  for (const n of names) {
    try {
      // a file of a newer format is not read
      const e = readableState(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")));
      if (e && e.budget !== "recorder" && typeof e.at === "number" && Array.isArray(e.results)) runs.push({ at: e.at, results: e.results });
    } catch {
      // an unreadable file is not evidence
    }
  }
  return runs.sort((a, b) => a.at - b.at);
}

/** The same technique, in the same folder, failing for the same worthwhile reason in `min` or more runs. */
export function findRecurring(runs, { min = LESSON_MIN_RUNS } = {}) {
  const seen = new Map();
  for (const run of runs) {
    const inRun = new Set();
    for (const r of run.results) {
      if (!r || (r.status !== "fail" && r.status !== "timeout") || !isCause(r.cause) || !CAUSES[r.cause].offer || !LABELS[r.technique]) continue;
      const key = `${r.technique}|${r.stack ?? "."}|${r.cause}`;
      if (inRun.has(key)) continue;
      inRun.add(key);
      const c = seen.get(key) ?? { technique: r.technique, stack: r.stack ?? ".", cause: r.cause, runs: 0, lastAt: 0 };
      c.runs++;
      c.lastAt = Math.max(c.lastAt, run.at);
      seen.set(key, c);
    }
  }
  return [...seen.values()].filter((c) => c.runs >= min).sort((a, b) => b.runs - a.runs || b.lastAt - a.lastAt);
}

/** The text of one lesson, or null when it can't be made safely. */
export function lessonFor(c) {
  const stack = safeStack(c.stack);
  const cause = CAUSES[c.cause];
  const label = LABELS[c.technique];
  if (!stack || !cause?.offer || !label) return null;
  const runs = Math.max(2, Math.min(99, c.runs | 0));
  const text = `${label}${stack === "." ? "" : ` in ${stack}`} failed in ${runs} verify runs because ${cause.lesson}. ${cause.advice}`.trim();
  const evidence = `verify evidence: the same failure in ${runs} runs (kept 14 days)`;
  return { text, evidence, ...scrubbed(text, evidence) };
}

// Scrub, and refuse what scrubbing would change: a lesson is never a redacted lesson.
function scrubbed(...parts) {
  const clean = parts.every((p) => redactSecrets(p).text === p && findSecrets(p).length === 0);
  return clean ? {} : { unsafe: true };
}

const ledgerPath = (cwd, opts) => path.join(verifyDir(cwd, opts), "lessons-offered.json");
function readLedger(cwd, opts) {
  try {
    const v = readableState(JSON.parse(fs.readFileSync(ledgerPath(cwd, opts), "utf8")));
    return v && typeof v.offered === "object" && v.offered ? v : { offered: {} };
  } catch {
    return { offered: {} };
  }
}

/**
 * Offer the recurring failures of this project as learnings for review.
 * @param {{cwd: string, env?: object, now?: number, capture?: Function, keys?: string[]}} o
 *   capture/keys: test seams (the capture function; the project's memory keys)
 * @returns {Promise<{offered: string[], known: number, refused: number, skipped: string|null}>}
 */
export async function offerLessons({ cwd, env = process.env, now = Date.now(), capture, keys } = {}) {
  const out = { offered: [], known: 0, refused: 0, skipped: null };
  const found = findRecurring(readRuns(cwd, { env }));
  if (!found.length) return out;
  const ledger = readLedger(cwd, { env });
  const fresh = found.filter((c) => !(now - (ledger.offered[`${c.technique}|${c.stack}|${c.cause}`] ?? 0) < OFFER_COOLDOWN_DAYS * DAY)).slice(0, MAX_OFFERS_PER_RUN);
  if (!fresh.length) return out;

  const project = path.resolve(cwd);
  let projectKeys = keys;
  if (!projectKeys) {
    try {
      projectKeys = await (await import("../memory/scope.mjs")).hookProjectKeys(project, { env });
    } catch {
      projectKeys = [];
    }
  }
  if (!projectKeys?.length) return { ...out, skipped: "memory is not bound to this project" };
  const scope = { kind: "project", dir: project, keys: projectKeys, source: "verify" };
  const record = capture ?? (await import("../memory/capture.mjs")).captureExplicit;

  for (const c of fresh) {
    const lesson = lessonFor(c);
    if (!lesson || lesson.unsafe) continue;
    let r;
    try {
      r = await record({ kind: "learning", fields: { text: lesson.text, kind: "gotcha", evidence: lesson.evidence }, scope, host: "verify", mode: "tools" });
    } catch {
      out.skipped = "the memory store is not available";
      break;
    }
    if (r?.status === "saved") {
      if (await acceptedBehindUs(r.id)) {
        out.refused++;
        continue;
      }
      out.offered.push(lesson.text);
    } else if (r?.status === "duplicate") out.known++;
    else continue;
    ledger.offered[`${c.technique}|${c.stack}|${c.cause}`] = now;
  }
  if (out.offered.length || out.known) {
    try {
      writePrivate(ledgerPath(cwd, { env }), JSON.stringify({ ...ledger, format: STATE_FORMAT }) + "\n");
    } catch {
      // the ledger only spares the user a repeat
    }
  }
  return out;
}

/** The guard: a lesson is only ever pending. A row that is already active is removed (true). */
async function acceptedBehindUs(id) {
  try {
    const handle = await (await import("../memory/episodic.mjs")).db();
    const row = handle?.get("SELECT status, accepted_by FROM learnings WHERE id = ?", [id]);
    // Pending (or held back) and not accepted by anyone: anything else is active, or on its way to being so.
    if (row && (row.accepted_by != null || (row.status !== "pending" && row.status !== "quarantined"))) {
      handle.run("DELETE FROM learnings WHERE id = ?", [id]);
      return true;
    }
  } catch {
    // no handle: nothing here could have been accepted
  }
  return false;
}
