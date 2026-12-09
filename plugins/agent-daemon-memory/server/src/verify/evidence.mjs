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

// A name that holds a credential: ends in (or is) one of these.
const SECRET_NAME = "(?:[A-Za-z0-9]+[_-])*(?:PASSWORD|PASSWD|PASS|PWD|COOKIES?|CREDENTIALS?|PRIVATE(?:[_-]?KEY)?|SECRET(?:[_-]ACCESS[_-]KEY)?|DATABASE[_-]URL|DB[_-]URL|TOKEN|AUTH(?:[_-]?TOKEN)?|API[_-]?KEY|ACCESS[_-]?KEY)";
// NAME=value, any value up to whitespace: a base64 or URL-safe secret has / + = - in it.
const ENV_ASSIGN = new RegExp(`\\b(${SECRET_NAME})(\\s*[=:]\\s*)("[^"]*"|'[^']*'|[^\\s"']+)`, "gi");
// A flag that names a credential (--password, --db-pass, --api-key, --token ...), with its value after = or as the next argument.
const SECRET_FLAG = /^--?[\w-]*(?:pass(?:word|wd)?|pwd|secret|token|cookie|credential|private-?key|api-?key|auth)[\w-]*$/i;
const USER_FLAG = /^(?:-u|--user|--proxy-user)$/;
const mark = (k) => `[redacted:${k}]`;

/** Argument-level scrubbing the pattern list can't see: the flag decides, not the value's shape. */
function scrubArgs(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    const eq = /^(--?[\w-]+)=([\s\S]*)$/.exec(a);
    if (eq && SECRET_FLAG.test(eq[1])) {
      out.push(`${eq[1]}=${mark("flag")}`);
    } else if (SECRET_FLAG.test(a) && i + 1 < args.length && !String(args[i + 1]).startsWith("-")) {
      out.push(a, mark("flag"));
      i++;
    } else if (USER_FLAG.test(a) && i + 1 < args.length) {
      // curl -u user:password: the user name stays, the password goes.
      const v = String(args[i + 1]);
      out.push(a, v.includes(":") ? `${v.split(":")[0]}:${mark("password")}` : v);
      i++;
    } else if (/^-p[^\s=-].{2,}$/.test(a) && !/^-p(?:ython|ytest)/.test(a)) {
      // mysql -pSecret: a password stuck to the flag (three or more characters; -pl and -p x are not).
      out.push(`-p${mark("password")}`);
    } else if (/^(?:https?|ftp|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^/\s:@]*:[^/\s@]+@/i.test(a)) {
      out.push(a.replace(/(\/\/[^/\s:@]*:)[^/\s@]+@/, `$1${mark("password")}@`));
    } else out.push(a);
  }
  return out;
}

const scrubAssign = (t) => t.replace(ENV_ASSIGN, (_m, k, sep) => `${k}${sep}${mark("env-assignment")}`);

/** One command line (argv) as text, with secret values replaced. */
export function scrubCommand(argv) {
  const list = Array.isArray(argv) ? argv : [String(argv ?? "")];
  const parts = (Array.isArray(argv) ? scrubArgs(list) : list).map((a) => {
    const s = scrubAssign(String(a));
    return /[\s"']/.test(s) ? JSON.stringify(s) : s;
  });
  // Scrub each argument and the joined line: a flag and its value can be split across two args.
  const each = parts.map((p) => scrubAssign(redactSecrets(p).text)).join(" ");
  return scrubAssign(redactSecrets(each).text);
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
