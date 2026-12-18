// The tree fingerprint of a folder: the git tree of its working tree (tracked and untracked files, not
// ignored ones), as flows' snapshot lines make it (`read-tree HEAD`, `add -A`, `write-tree` on a temporary
// index, with the run's `.flows-meta` folder left out; the index is seeded from a copy of the repository's own when it can be, see seedFromIndex). A verify run stores it in its record, so a later
// reader can tell whether the tree it is looking at is the tree the checks ran on: a pass from round 1 is
// not a pass for round 2's edits.
//
//   treeOf(dir, {env})        the tree sha of dir's working tree, or null (not a git folder, a git error)
//   treeOfRef(dir, ref, env)  the tree sha of a ref or sha in dir's repository, or null
//
// git runs with no shell and no fsmonitor; the index is a temporary file in the verify folder and never the
// repository's own, so the user's index is untouched. A failure gives null and a null fingerprint never matches.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { verifyDir, writePrivate } from "./state.mjs";
import { plainGitDir, safeGit } from "./git-safe.mjs";

export const META_FOLDER = ".flows-meta";
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const LINKS_FOLDER = ".verify-symlink-targets";
const MAX_LINKS = 200;
const MAX_TARGET_FILES = 2000;
const MAX_TARGET_BYTES = 32 * 1024 * 1024;

// `timeout` is ms, or an absolute deadline ({deadline}: ms since the epoch) from which each call takes what is left.
// git runs through git-safe.mjs: no filter, textconv, hook or attributes file from the repo runs.
function runGit(git, args, extra = {}, timeout = 30000) {
  if (typeof timeout === "object") timeout = Math.max(1, Math.min(timeout.timeoutMs ?? 30000, timeout.deadline - Date.now()));
  return git(args, { extra, timeout }).trim();
}

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");

/** A digest of what a symlink points at: a file's content, or a folder's files (capped); null when it points at nothing readable. */
function targetDigest(abs) {
  let files = 0;
  let bytes = 0;
  const walk = (p) => {
    const st = fs.statSync(p);
    if (st.isFile()) {
      files++;
      bytes += st.size;
      if (files > MAX_TARGET_FILES || bytes > MAX_TARGET_BYTES) return `big:${files}:${bytes}`;
      return sha256(fs.readFileSync(p));
    }
    if (!st.isDirectory()) return "other";
    const h = crypto.createHash("sha256");
    for (const n of fs.readdirSync(p).sort()) {
      if (n === ".git") continue;
      let d;
      try {
        d = walk(path.join(p, n));
      } catch {
        d = "unreadable";
      }
      h.update(`${n}\0${d}\0`);
      if (files > MAX_TARGET_FILES || bytes > MAX_TARGET_BYTES) break;
    }
    return h.digest("hex");
  };
  try {
    return walk(abs);
  } catch {
    return null;
  }
}

/**
 * git stores a symlink as its link text, so a change behind a link (a file outside the repository, one in an
 * ignored folder) would not move the fingerprint. For each symlink whose target the index does not hold, add a
 * synthetic entry under .verify-symlink-targets/ whose blob is the target's content digest. A tree with no such
 * link has no extra entry, so its fingerprint is the plain git tree (what flows' snapshots compare against).
 */
function addSymlinkTargets(dir, git, e, budget, listing) {
  listing ??= runGit(git, ["ls-files", "-s", "-z"], e, budget)
    .split("\0")
    .map((rec) => /^(\d+) [0-9a-f]+ \d\t([\s\S]*)$/.exec(rec))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]);
  const held = new Set();
  const links = [];
  for (const [mode, name] of listing) {
    held.add(name);
    if (mode === "120000") links.push(name);
  }
  if (!links.length) return false; // nothing added: the tree already written stands
  const top = fs.realpathSync(runGit(git, ["rev-parse", "--show-toplevel"], e, budget) || dir);
  const heldDirs = new Set();
  for (const f of held) for (let d = path.posix.dirname(f); d && d !== "."; d = path.posix.dirname(d)) heldDirs.add(d);
  const entries = [];
  for (const rel of links.slice(0, MAX_LINKS)) {
    let target;
    try {
      target = fs.realpathSync(path.join(top, rel));
    } catch {
      entries.push([rel, "dangling"]);
      continue;
    }
    const within = path.relative(top, target).split(path.sep).join("/");
    const inside = within && !within.startsWith("..") && !path.isAbsolute(within);
    // A target the index already holds (a tracked file, or a folder with tracked files) is in the tree on its own.
    if (inside && (held.has(within) || heldDirs.has(within))) continue;
    entries.push([rel, targetDigest(target) ?? "unreadable"]);
  }
  if (links.length > MAX_LINKS) entries.push(["(more)", `${links.length}`]);
  let added = 0;
  for (const [rel, digest] of entries) {
    const blob = git(["hash-object", "-w", "--no-filters", "--stdin"], { extra: e, timeout: 30000, input: `${rel}\0${digest}\n` }).trim();
    runGit(git, ["update-index", "--add", "--cacheinfo", `100644,${blob},${LINKS_FOLDER}/${sha256(rel).slice(0, 24)}`], e, budget);
    added++;
  }
  // The contract: true exactly when the index was changed here, so the caller must write the tree again.
  return added > 0;
}

/**
 * The entries of a git index file as [[mode, path]], read in JS (index versions 2, 3 and 4), or null for anything this reader does not know
 * (a split index, an unknown version, a short or odd file): the caller then asks `git ls-files`. Saves one git process per fingerprint, which
 * is 50-80 ms on Windows. `oidLen` is the object id's length in bytes (20 for SHA-1, 32 for SHA-256).
 */
export function readIndexEntries(file, oidLen) {
  let b;
  try {
    b = fs.readFileSync(file);
  } catch {
    return null;
  }
  if (b.length < 12 + oidLen || b.toString("latin1", 0, 4) !== "DIRC") return null;
  const version = b.readUInt32BE(4);
  if (version < 2 || version > 4) return null;
  const count = b.readUInt32BE(8);
  const end = b.length - oidLen;
  const out = [];
  let at = 12;
  let prev = Buffer.alloc(0);
  for (let n = 0; n < count; n++) {
    const fixed = 40 + oidLen + 2;
    if (at + fixed > end) return null;
    const mode = b.readUInt32BE(at + 24);
    const flags = b.readUInt16BE(at + 40 + oidLen);
    let p = at + fixed;
    if (flags & 0x4000) {
      if (version < 3) return null;
      p += 2;
    }
    let name;
    if (version === 4) {
      // The name is the previous one less its last `strip` bytes, then the bytes up to a NUL (no padding).
      let c = b[p++];
      let strip = c & 127;
      while (c & 128) {
        if (p >= end) return null;
        c = b[p++];
        strip = ((strip + 1) << 7) | (c & 127);
      }
      const z = b.indexOf(0, p);
      if (z < 0 || z >= end || strip > prev.length) return null;
      name = Buffer.concat([prev.subarray(0, prev.length - strip), b.subarray(p, z)]);
      at = z + 1;
    } else {
      const z = b.indexOf(0, p);
      if (z < 0 || z >= end) return null;
      name = b.subarray(p, z);
      // The entry is padded with 1 to 8 NULs to a multiple of 8 bytes.
      at += Math.ceil((z - at + 1) / 8) * 8;
    }
    prev = name;
    // A sparse index holds whole folders as one entry (mode 040000): the listing would not name the files in them.
    if (mode === 0o40000) return null;
    out.push([mode.toString(8).padStart(6, "0"), name.toString("utf8")]);
  }
  // Extensions: a split index ("link") keeps entries in another file, a sparse one ("sdir") folds folders: either way this listing is short.
  while (at + 8 <= end) {
    const sig = b.toString("latin1", at, at + 4);
    if (sig === "link" || sig === "sdir") return null;
    at += 8 + b.readUInt32BE(at + 4);
  }
  return at === end ? out : null;
}

/** HEAD's commit from a plain repository's files (a detached sha, a loose ref or packed-refs), or null: then git is asked. */
function headOf(gitDir) {
  const SHA_ANY = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
  const head = fs.readFileSync(path.join(gitDir, "HEAD"), "utf8").trim();
  if (SHA_ANY.test(head)) return head;
  const ref = /^ref: (refs\/heads\/[^\0\s]+)$/.exec(head)?.[1];
  if (!ref || ref.split("/").some((p) => p === ".." || p === "." || !p)) return null;
  try {
    const sha = fs.readFileSync(path.join(gitDir, ...ref.split("/")), "utf8").trim();
    return SHA_ANY.test(sha) ? sha : null;
  } catch {
    // not loose: packed-refs below
  }
  try {
    for (const line of fs.readFileSync(path.join(gitDir, "packed-refs"), "utf8").split("\n")) {
      const m = /^([0-9a-f]{40}(?:[0-9a-f]{24})?) (.+)$/.exec(line.trim());
      if (m && m[2] === ref) return m[1];
    }
  } catch {
    // no packed-refs
  }
  return null;
}

/**
 * Seed the temporary index from a copy of the repository's own index instead of `git read-tree HEAD`: one git process less, and git add
 * then trusts the copy's stat data instead of hashing every tracked file again. → true when seeded; false means "run read-tree HEAD".
 * Only for a plain repository (plainGitDir) whose HEAD is a commit, whose index this file's reader understands (not split, not sparse),
 * with no sparse checkout and no index.lock (someone is writing it). After `add -A` the two seeds give the same tree except in two rare
 * cases, both about ignored files: one tracked at HEAD but removed with `git rm --cached` is left out, and one force-added (`git add -f`)
 * but not yet committed is kept. Both follow the user's index, which is what `git commit` would record.
 */
function seedFromIndex(dir, index, env) {
  try {
    const g = plainGitDir(dir, { env });
    if (!g) return false;
    if (fs.existsSync(path.join(g.gitDir, "index.lock")) || fs.existsSync(path.join(g.gitDir, "info", "sparse-checkout"))) return false;
    const config = fs.readFileSync(path.join(g.gitDir, "config"), "utf8");
    if (/^\s*sparse(checkout|checkoutcone|index)\s*=\s*(true|yes|on|1)\s*$/im.test(config)) return false;
    if (!headOf(g.gitDir)) return false; // no commit yet (read-tree HEAD fails there too): keep that path's answer
    const oidLen = /^\s*objectformat\s*=\s*sha256\s*$/im.test(config) ? 32 : 20;
    const own = path.join(g.gitDir, "index");
    if (!readIndexEntries(own, oidLen)) return false;
    fs.copyFileSync(own, index);
    // The copy must be the file just checked: a writer that renamed a new index in between is caught by reading the copy again.
    if (!readIndexEntries(index, oidLen)) {
      fs.rmSync(index, { force: true });
      return false;
    }
    return true;
  } catch {
    fs.rmSync(index, { force: true });
    return false;
  }
}

export function treeOf(dir, { env = process.env, timeoutMs = 30000, deadline = Infinity } = {}) {
  const budget = { timeoutMs, deadline };
  const index = path.join(verifyDir(dir, { env }), `tree-${process.pid}-${Date.now()}.index`);
  try {
    writePrivate(index, ""); // creates the folder, 0700
    fs.rmSync(index, { force: true });
    const e = { GIT_INDEX_FILE: index };
    const git = safeGit(dir, env);
    if (!seedFromIndex(dir, index, env)) runGit(git, ["read-tree", "HEAD"], e, budget);
    runGit(git, ["add", "-A", "--", ":/", `:(exclude,literal)${META_FOLDER}`], e, budget);
    // write-tree first: its length says the hash (SHA-1 or SHA-256), so the index can be read without `git ls-files`. With no symlink to
    // follow (the usual case) that tree is the answer; with one, the synthetic entries go in and the tree is written again.
    let sha = runGit(git, ["write-tree"], e, budget);
    if (!SHA.test(sha)) return null;
    if (addSymlinkTargets(dir, git, e, budget, readIndexEntries(index, sha.length / 2))) sha = runGit(git, ["write-tree"], e, budget);
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  } finally {
    fs.rmSync(index, { force: true });
  }
}

export function treeOfRef(dir, ref, { env = process.env } = {}) {
  if (typeof ref !== "string" || !ref || ref.startsWith("-") || /[\0\r\n]/.test(ref) || ref.length > 200) return null;
  try {
    const sha = runGit(safeGit(dir, env), ["rev-parse", "--verify", "-q", "--end-of-options", `${ref}^{tree}`]);
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/** The paths that differ between two trees (or tree-ish refs) of dir's repository, or null on a git error. */
export function changedPaths(dir, a, b, { env = process.env, timeoutMs = 30000, deadline = Infinity } = {}) {
  for (const x of [a, b]) if (typeof x !== "string" || !x || x.startsWith("-") || /[\0\r\n]/.test(x) || x.length > 200) return null;
  try {
    return runGit(safeGit(dir, env), ["diff-tree", "-r", "--name-only", "--no-textconv", "-z", a, b], {}, { timeoutMs, deadline }).split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

/** A file's text at a tree-ish (tree, commit or ref) of dir's repository, or null (absent, or a git error). */
export function fileAt(dir, ref, rel, { env = process.env } = {}) {
  if (typeof ref !== "string" || !ref || ref.startsWith("-") || /[\0\r\n]/.test(ref) || /[\0\r\n]/.test(rel) || String(rel).startsWith(":")) return null;
  try {
    return safeGit(dir, env)(["show", `${ref}:${rel}`], { maxBuffer: 8 * 1024 * 1024, timeout: 10000 });
  } catch {
    return null;
  }
}

/** Did a package.json's `scripts` differ between two tree-ishes? (A dependency bump is no script change.) Unreadable counts as changed. */
export function scriptsChanged(dir, a, b, rel, { env = process.env } = {}) {
  const scripts = (ref) => {
    const text = fileAt(dir, ref, rel, { env });
    if (text == null) return null;
    try {
      return JSON.stringify(JSON.parse(text).scripts ?? {});
    } catch {
      return "unparseable";
    }
  };
  const x = scripts(a);
  const y = scripts(b);
  return x !== y;
}
