// Shared helpers for the verify engine's tests: copy a fixture project to a temp
// folder (dropping the ".txt" that keeps fixture JS out of the repo's own test run),
// make it a git repo with one commit, and give each test a temp home.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { detectProject } from "../src/verify/detect.mjs";
import { selectTechniques } from "../src/verify/select.mjs";
import { grantFingerprints, repoTrust } from "../src/verify/repo-trust.mjs";
import { issueProof } from "../src/security/user-proof.mjs";
import { mutationTrustItems } from "../src/verify/mutate.mjs";
import { outsideRunnerEnv } from "./child-env.mjs";

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures", "verify");

const made = [];
export function tmpDir(prefix) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  made.push(d);
  return d;
}
export function cleanup() {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

function copy(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    if (e.isDirectory()) copy(src, path.join(to, e.name));
    else fs.copyFileSync(src, path.join(to, e.name.replace(/\.((c|m)?[jt]s)\.txt$/, ".$1")));
  }
}

export function git(cwd, args) {
  const r = spawnSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=t", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

/** A copy of fixture `name` in a temp folder; with commit, a git repo whose HEAD holds it all. */
export function fixture(name, { commit = true } = {}) {
  const dir = path.join(tmpDir(`ad-verify-${name}-`), name);
  copy(path.join(FIXTURES, name), dir);
  if (commit) {
    git(dir, ["init", "-q"]);
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "base"]);
  }
  return dir;
}

/** Append a line to a file in the fixture (a diff against HEAD). */
export function touch(dir, rel, line = "// changed\n") {
  fs.appendFileSync(path.join(dir, rel), line);
}

/** An env whose home and ad root are a fresh temp folder. */
export function tempHomeEnv() {
  const home = tmpDir("ad-verify-home-");
  const env = outsideRunnerEnv({ home, extra: { AD_ROOT: path.join(home, ".agent-daemon") } });
  return { home, env };
}

export const hasPython = () => {
  for (const p of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    const r = spawnSync(p, ["--version"], { encoding: "utf8", windowsHide: true });
    if (r.status === 0) return p;
  }
  return null;
};

/**
 * What the user does once with `verify trust-repo`: trust this folder's own commands (every command of the whole
 * project's full plan, and the mutation tools it has) in the ad root `env` names. Returns `dir`.
 */
export function trustRepo(dir, env) {
  const detection = detectProject(dir, { changed: [] });
  const trust = repoTrust(selectTechniques(detection, { budget: "full" }), detection.root, { env });
  grantFingerprints(detection.root, [...trust.items.map((i) => i.fp), ...mutationTrustItems({ repo: detection.root, env }).map((i) => i.fp)], { env, proof: issueProof() });
  return dir;
}
