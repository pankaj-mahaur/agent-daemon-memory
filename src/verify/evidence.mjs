// Evidence of a verify run: per technique the counts, exit code, duration and the
// command with secrets scrubbed. Never the raw output. Kept 14 days.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { redactSecrets } from "../security/secret-patterns.mjs";
import { STATE_FORMAT, verifyDir, writePrivate } from "./state.mjs";
import { isCause } from "./causes.mjs";

export const EVIDENCE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/** One command line (argv) as text, with secret values replaced. */
export function scrubCommand(argv) {
  const parts = (Array.isArray(argv) ? argv : [String(argv ?? "")]).map((a) => {
    const s = String(a);
    return /[\s"']/.test(s) ? JSON.stringify(s) : s;
  });
  // Scrub each argument and the joined line: a flag and its value can be split across two args.
  const each = parts.map((p) => redactSecrets(p).text).join(" ");
  return redactSecrets(each).text;
}

/** The record stored for one technique result: fixed fields only. */
export function evidenceRecord(r) {
  return {
    technique: redactSecrets(String(r.id)).text,
    // A folder name is the project's own, but a secret in one is still never stored.
    stack: redactSecrets(String(r.stack ?? ".")).text,
    status: String(r.status),
    reason: r.reason ? redactSecrets(String(r.reason)).text : undefined,
    // A code from the fixed list (causes.mjs), never the output's words.
    ...(isCause(r.cause) ? { cause: r.cause } : {}),
    exitCode: typeof r.exitCode === "number" ? r.exitCode : null,
    durationMs: Math.round(Number(r.durationMs) || 0),
    counts: r.counts ? { passed: r.counts.passed | 0, failed: r.counts.failed | 0, skipped: r.counts.skipped | 0, total: r.counts.total | 0, runner: String(r.counts.runner ?? "") } : null,
    commands: (r.commands ?? []).map(scrubCommand),
  };
}

export function evidenceDir(cwd, opts) {
  return path.join(verifyDir(cwd, opts), "evidence");
}

/** Write one run's evidence file and prune old ones. Returns the file. */
export function writeEvidence(cwd, results, { now = Date.now(), budget, sessionId, ...opts } = {}) {
  const dir = evidenceDir(cwd, opts);
  const file = path.join(dir, `${new Date(now).toISOString().replace(/[:.]/g, "-")}-${process.pid}-${crypto.randomBytes(3).toString("hex")}.json`);
  writePrivate(file, JSON.stringify({ format: STATE_FORMAT, at: now, budget, session: sessionId ? String(sessionId).slice(0, 80) : undefined, results: results.map(evidenceRecord) }, null, 2) + "\n");
  pruneEvidence(dir, { now });
  return file;
}

/** Remove evidence files older than `days`. Returns how many went. */
export function pruneEvidence(dir, { now = Date.now(), days = EVIDENCE_DAYS } = {}) {
  let removed = 0;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  for (const n of names) {
    if (!n.endsWith(".json")) continue;
    const f = path.join(dir, n);
    try {
      if (now - fs.statSync(f).mtimeMs > days * DAY) {
        fs.rmSync(f, { force: true });
        removed++;
      }
    } catch {}
  }
  return removed;
}
