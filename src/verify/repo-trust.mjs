// The first-run trust gate for a repo's own commands.
//
// verify runs the repo's tests: `npm test` runs whatever package.json says, `node_modules/.bin/stryker`
// is a file the repo ships. That is the repo's code under the user's account, so before verify runs
// it the user says yes once, in their own terminal, for exactly those commands:
//
//   repoTrust(plan, cwd, { env })     what would run, its fingerprints, and whether each is trusted
//   grantRepoTrust(trust, { env })    record them (the CLI's `verify trust-repo`, after the user-only gate + typed code)
//   refusalText(trust, ...)           what a refused tool call says
//
// A command's fingerprint covers what makes it do something different: its argv, the tool's resolved
// path (and the file's content when the tool lives in the repo), the package.json scripts it uses
// (the script, pre<script>, post<script>) and any repo file it is handed (node_modules/jest/bin/jest.js).
// A changed fingerprint is a new command and asks again. A pass is still only as trustworthy as the
// repo's own tests: this gate stops a repo from running code the user never saw, not from lying.
//
// TODO(fix/security-self-protect): trusted-repos.json is a user-only switch file: once the shared
// signing helper lands, grant signs it and an unsigned or badly signed file trusts nothing.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { command as productCommand } from "../product.mjs";
import { resolveTool } from "./run.mjs";
import { STATE_FORMAT, readableState, writePrivate } from "./state.mjs";
import { scrubCommand } from "./evidence.mjs";

export const trustFilePath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "verify", "trusted-repos.json");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const MAX_FILE = 20 * 1024 * 1024;
const MAX_FPS = 400;

function fileDigest(f) {
  try {
    const st = fs.statSync(f);
    if (!st.isFile()) return "not-a-file";
    if (st.size > MAX_FILE) return `size:${st.size}:${st.mtimeMs}`;
    return sha(fs.readFileSync(f));
  } catch {
    return "missing";
  }
}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
const inside = (root, p) => {
  const r = path.relative(root, p);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

// Parse-only checks that run none of the repo's code: their file arguments change with every diff.
const parseOnly = (c) => (c.tool === "node" && c.args[0] === "--check") || (c.tool === "python" && c.args[0] === "-m" && c.args[1] === "py_compile");
const PM = new Set(["npm", "yarn", "pnpm", "bun"]);

/** The package.json scripts a package-manager command runs: name, pre<name>, post<name>. */
function scriptsUsed(c, cwd) {
  if (!PM.has(c.tool)) return null;
  const a = c.args.filter((x) => !String(x).startsWith("-"));
  const name = a[0] === "run" || a[0] === "run-script" ? a[1] : a[0];
  if (!name) return null;
  let scripts = {};
  try {
    scripts = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")).scripts ?? {};
  } catch {}
  const pick = (n) => (typeof scripts[n] === "string" ? scripts[n] : null);
  return { name, body: pick(name), pre: pick(`pre${name}`), post: pick(`post${name}`) };
}

/** Which of the tool's own files the repo ships (a wrapper, a local bin): their content is part of the fingerprint. */
function toolFiles(c, cwd, resolved) {
  const files = [];
  if (c.wrapper === "gradle") {
    for (const f of ["gradlew", "gradlew.bat", "gradle/wrapper/gradle-wrapper.jar", "gradle/wrapper/gradle-wrapper.properties"]) files.push(path.join(cwd, f));
  }
  if (resolved?.cmd) files.push(resolved.cmd, ...(resolved.prefix ?? []).filter((p) => typeof p === "string" && !p.startsWith("-") && path.isAbsolute(p)));
  return files;
}

/**
 * The fingerprint of one command.
 * @param {{ tool: string, args: string[], wrapper?: string }} c
 */
export function commandFingerprint(c, { cwd, root, env = process.env, resolve = resolveTool } = {}) {
  const rootReal = real(root ?? cwd);
  const resolved = c.wrapper ? null : resolve(c.tool, { env });
  const parts = { tool: c.tool, args: c.args, cwd: path.relative(rootReal, real(cwd)) || ".", scripts: scriptsUsed(c, cwd) };
  parts.resolved = resolved ? [resolved.cmd, ...(resolved.prefix ?? [])] : null;
  parts.files = {};
  for (const f of toolFiles(c, cwd, resolved)) {
    const r = real(f);
    // Content only for files the repo controls; a system tool's path is its identity.
    parts.files[inside(rootReal, r) ? path.relative(rootReal, r) : r] = inside(rootReal, r) ? fileDigest(r) : "system";
  }
  for (const a of c.args) {
    const s = String(a);
    if (s.startsWith("-") || path.isAbsolute(s) || s.includes("..")) continue;
    const f = path.join(cwd, s);
    if (/[\\/]/.test(s) || /\.(m?js|cjs|py|rb|sh)$/.test(s)) if (fs.existsSync(f)) parts.files[s] = fileDigest(f);
  }
  return sha(JSON.stringify(parts));
}

/** Fingerprint a repo-shipped file set (mutation tools): a name and the files whose content decides what runs. */
export function filesFingerprint(name, files, { root }) {
  const rootReal = real(root);
  const parts = { name, files: {} };
  for (const f of files) {
    const r = real(f);
    parts.files[inside(rootReal, r) ? path.relative(rootReal, r) : r] = inside(rootReal, r) ? fileDigest(r) : "system";
  }
  return sha(JSON.stringify(parts));
}

function readTrusted({ env }) {
  try {
    const v = readableState(JSON.parse(fs.readFileSync(trustFilePath({ env }), "utf8")));
    return v && v.repos && typeof v.repos === "object" ? v.repos : {};
  } catch {
    return {};
  }
}

const repoKey = (root) => {
  const r = real(root);
  return process.platform === "win32" ? r.toLowerCase() : r;
};

/**
 * What a plan would run, and whether the user trusted it.
 * @returns {{ root: string, items: { shown: string, fp: string, trusted: boolean }[], hash: string, trusted: boolean, nothing: boolean }}
 */
export function repoTrust(plan, cwd, { env = process.env, resolve = resolveTool } = {}) {
  const root = path.resolve(cwd);
  const known = new Set(readTrusted({ env })[repoKey(root)]?.fps ?? []);
  const items = [];
  const seen = new Set();
  for (const t of plan?.techniques ?? []) {
    for (const c of t.commands ?? []) {
      if (parseOnly(c)) continue;
      const fp = commandFingerprint(c, { cwd: t.cwd ?? root, root, env, resolve });
      if (seen.has(fp)) continue;
      seen.add(fp);
      items.push({ shown: scrubCommand([c.tool, ...c.args]), fp, trusted: known.has(fp) });
    }
  }
  const hash = sha(items.map((i) => i.fp).sort().join("\n")).slice(0, 12);
  return { root, items, hash, trusted: items.every((i) => i.trusted), nothing: items.length === 0 };
}

/** A single fingerprint (mutation tool) judged the same way. */
export function fingerprintTrusted(root, fp, { env = process.env } = {}) {
  return (readTrusted({ env })[repoKey(root)]?.fps ?? []).includes(fp);
}

/** Record these fingerprints as trusted for the repo (the user-only caller has already confirmed). */
export function grantFingerprints(root, fps, { env = process.env, now = Date.now() } = {}) {
  const repos = readTrusted({ env });
  const key = repoKey(root);
  const merged = [...new Set([...(repos[key]?.fps ?? []), ...fps])].slice(-MAX_FPS);
  repos[key] = { at: now, fps: merged };
  writePrivate(trustFilePath({ env }), JSON.stringify({ format: STATE_FORMAT, repos }, null, 2) + "\n");
}

export const grantRepoTrust = (trust, opts = {}) => grantFingerprints(trust.root, trust.items.map((i) => i.fp), opts);

/** The commands the user is being asked about, as lines. */
export const untrustedLines = (trust) => trust.items.filter((i) => !i.trusted).map((i) => `  ${i.shown}`);

/** The text a refused tool call returns. `userCommand`: how the user runs the trust command in their own terminal. */
export function refusalText(trust, { tool = "verify_run", userCommand = productCommand("verify trust-repo") } = {}) {
  const lines = untrustedLines(trust).slice(0, 8);
  return [
    `refused: ${tool} ran nothing. This repo's own commands have not been trusted yet (they run the repo's own code under your account):`,
    ...lines,
    `Ask the user to review them and run \`${userCommand} --cwd ${JSON.stringify(trust.root)}\` in their own terminal (it asks for a typed code). A command that changes asks again. A pass is only as trustworthy as the repo's own tests.`,
  ].join("\n");
}
