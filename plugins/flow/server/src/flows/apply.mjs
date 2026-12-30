// Apply and undo.
// `flows-apply <run-id>` in the plugin's scripts/ runs this on the main thread at the end of a run whose
// checks passed; nobody is asked. It is the package's one git-write path: pre-apply-<k> and applied-<k> snapshots on a
// temp index and create-only refs, plus the user's files, each written check → temp → re-check →
// rename. The user's index and stash are never touched; ignored paths, folders and links in the
// user's tree are skipped; a user-changed file is skipped unless `--merge` was given, and a file that
// decides what git, a hook runner, an agent, an editor or the shell runs is left out and listed.
//
// Working-tree forms come from `git cat-file --filters`, so core.autocrlf round-trips. On hosts
// without symlinks (Git for Windows, core.symlinks=false) a 120000 entry is written as a plain
// file holding the link text, the way git itself checks it out; where core.filemode=false the
// run carries no mode changes and Apply keeps the user's file mode.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { configPathReason, hasDotGit, runnableReason, unsafeLinkTarget } from "./dotgit.mjs";
import { headRef, hooksFolder, must, workspaceRunner } from "./git.mjs";
import { lsTree } from "./verify.mjs";

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

function current(abs) {
  try {
    const st = fs.lstatSync(abs);
    // a link's identity is its target: a link the user re-points no longer matches what Apply wrote
    if (st.isSymbolicLink()) return { kind: "link", hash: `link:${sha256(Buffer.from(fs.readlinkSync(abs)))}` };
    if (st.isDirectory()) return { kind: "dir", hash: null };
    return { kind: "file", hash: sha256(fs.readFileSync(abs)), mode: st.mode };
  } catch {
    return { kind: "absent", hash: "absent" };
  }
}

/** Is any folder between the tree's root and `abs` a link? (lstat of each ancestor, so a link is never followed.) */
function linkedAncestor(T, abs) {
  let cur = T;
  for (const seg of path.relative(T, path.dirname(abs)).split(path.sep).filter(Boolean)) {
    cur = path.join(cur, seg);
    try {
      if (fs.lstatSync(cur).isSymbolicLink()) return true;
    } catch {
      return false; // nothing here yet: the folders below it don't exist either
    }
  }
  return false;
}

/** Does the nearest existing ancestor of `abs` resolve inside the tree's real root? */
function resolvesInside(T, abs) {
  let root;
  try {
    root = fs.realpathSync(T);
  } catch {
    return false;
  }
  for (let d = path.dirname(abs); ; ) {
    try {
      const rel = path.relative(root, fs.realpathSync(d));
      return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
    } catch (e) {
      if (e?.code !== "ENOENT" && e?.code !== "ENOTDIR") return false;
      const up = path.dirname(d);
      if (up === d) return false;
      d = up;
    }
  }
}

/** The real path of `p`, judged by its nearest existing ancestor (the rest is spelled as given). */
function realNearest(p) {
  let cur = p;
  const rest = [];
  for (;;) {
    try {
      const r = fs.realpathSync(cur);
      return rest.length ? path.join(r, ...rest.reverse()) : r;
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return p;
      rest.push(path.basename(cur));
      cur = up;
    }
  }
}

/**
 * Where would a link at `abs` with this target physically point? Its folder is resolved through the
 * links already on disk, the target is joined to that real folder, and the result is resolved the same
 * way: it must sit inside the real tree. (The text alone can't say: with `a -> .`, `a/..` is the
 * tree's parent.)
 */
export function linkStaysInside(T, abs, target) {
  let realT;
  try {
    realT = fs.realpathSync(T);
  } catch {
    return false;
  }
  const dest = realNearest(path.resolve(realNearest(path.dirname(abs)), target));
  const rel = path.relative(realT, dest);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** A write or delete of `abs` must stay inside the user's tree and never go through a linked folder. */
const reaches = (T, abs) => !linkedAncestor(T, abs) && resolvesInside(T, abs);
const LINKED = "a link in your tree";
const LINKED_OUT = "a link that would point outside the tree";

/** The working-tree bytes of `commit:p`, or null when the path isn't in that commit. */
export function wform(git, commit, p) {
  const r = git(["cat-file", "--filters", `${commit}:${p}`]);
  return r.status === 0 ? r.out : null;
}

const isBinary = (b) => b !== null && b.subarray(0, 8000).includes(0);

/** Three-way merge of bytes with `git merge-file -p`. → Buffer or null on conflict/binary/error. */
function merge3(git, scratch, ours, base, theirs) {
  if ([ours, base, theirs].some(isBinary)) return null;
  const f = (n, b) => {
    const p = path.join(scratch, n);
    fs.writeFileSync(p, b ?? Buffer.alloc(0));
    return p;
  };
  const r = git(["merge-file", "-p", "-q", f("ours", ours), f("base", base), f("theirs", theirs)]);
  return r.status === 0 ? r.out : null;
}

function writeChecked(abs, bytes, mode, expectHash, { symlink = false, T } = {}) {
  const dir = path.dirname(abs);
  if (T && !reaches(T, abs)) throw new Error(LINKED);
  fs.mkdirSync(dir, { recursive: true });
  // the folders were just made (or were there): check again, so a link swapped in meanwhile writes nothing
  if (T && !reaches(T, abs)) throw new Error(LINKED);
  const tmp = path.join(dir, `.flows-tmp-${crypto.randomBytes(6).toString("hex")}`);
  try {
    writeTmp(tmp, bytes, mode, symlink);
    const asLink = symlink && fs.lstatSync(tmp).isSymbolicLink();
    // a link is judged by where it physically lands, before it is put in place and again once it is there
    if (T && asLink && !linkStaysInside(T, abs, bytes.toString("utf8"))) throw new Error(LINKED_OUT);
    if (current(abs).hash !== expectHash) {
      fs.rmSync(tmp, { force: true });
      return false;
    }
    if (T && !reaches(T, abs)) throw new Error(LINKED);
    fs.renameSync(tmp, abs);
    if (T && asLink && !linkStaysInside(T, abs, fs.readlinkSync(abs))) {
      fs.rmSync(abs, { force: true });
      throw new Error(LINKED_OUT);
    }
    return true;
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

function writeTmp(tmp, bytes, mode, symlink) {
  if (symlink) {
    try {
      fs.symlinkSync(bytes.toString("utf8"), tmp);
    } catch {
      fs.writeFileSync(tmp, bytes); // no symlink support: the link text as a plain file, like git
    }
  } else {
    fs.writeFileSync(tmp, bytes);
    if (mode !== null) {
      try {
        fs.chmodSync(tmp, mode);
      } catch {}
    }
  }
}

function removeChecked(abs, expectHash, T) {
  if (T && !reaches(T, abs)) throw new Error(LINKED);
  if (current(abs).hash !== expectHash) return false;
  fs.rmSync(abs, { force: true });
  return true;
}

/** Snapshot the listed paths of T (as they are now) on a temp index from `from`. → commit SHA */
function snapshotPaths(git, { index, from, parent, paths, message }) {
  fs.rmSync(index, { force: true });
  must(git, ["read-tree", from], { indexFile: index });
  const present = paths;
  if (present.length) {
    // -A records deletions too; paths absent from both the tree and the index are dropped first
    const known = new Set(lsTree(git, from, present).map((e) => e.path));
    const take = present.filter((p) => known.has(p) || fs.existsSync(path.join(git.dir, p)));
    if (take.length) must(git, ["add", "-A", "--", ...take.map((p) => `:(literal)${p}`)], { indexFile: index });
  }
  const tree = must(git, ["write-tree"], { indexFile: index });
  return must(git, ["commit-tree", "-p", parent, "-m", message, tree], { config: ["user.name=flows", "user.email=flows@invalid"] });
}

function createRef(git, ref, sha) {
  const r = git(["update-ref", "--create-reflog", ref, sha, ""]);
  if (r.status !== 0) {
    // re-creating a ref that already points at the same SHA counts as done (round 15)
    const cur = git(["rev-parse", "-q", "--verify", ref]).out?.toString("utf8").trim();
    if (cur !== sha) throw new Error(`git update-ref ${ref} failed`);
  }
}

/**
 * Plan and apply a run's change to the user's tree.
 * @param git a runner for T allowing GIT_APPLY_WRITES (git.dir = T)
 * @param run { runId, base, end0, endLast, runDir }
 * @param opts { merge: false, k, record } — `record(rec)` is called once, after the undo point and before the first
 *   write, with what is about to be written (`pending: true`), so a crash in between still leaves something to undo
 * → { k, pre, applied, written: [{path, hash, mode, userMode}], skipped: [{path, why}], leftOut: [{path, why}],
 *   runnable: [{path, why}], setup: [path] }
 *   `leftOut`: paths of dotgit.mjs's closed config list. They decide what git, a hook runner, an agent, an editor
 *   or the shell runs, so no run writes them; the rest of the run is applied. `runnable`: written files that run
 *   when someone runs the build or CI, to be named first. `userMode`: the file's mode before Apply (null: no file).
 *
 * Never written, whatever the run holds: any path with a `.git` component (git's own state), a
 * submodule entry (mode 160000, or a file that became one), a link whose target is absolute or
 * leaves the tree.
 */
export function applyRun(git, run, { merge = false, k = 1, record = null } = {}) {
  for (const s of [run.base, run.end0, run.endLast]) if (!SHA.test(s ?? "")) throw new Error("the run's snapshot SHAs are missing");
  const T = git.dir;
  const scratch = path.join(run.runDir, `apply-${k}`);
  fs.mkdirSync(scratch, { recursive: true });
  const names = must(git, ["diff", "--name-status", "-z", "--no-renames", "--no-ext-diff", "--no-textconv", run.end0, run.endLast]).split("\0").filter(Boolean);
  const changes = [];
  for (let i = 0; i < names.length; i += 2) changes.push({ st: names[i], p: names[i + 1] });
  changes.sort((a, b) => (b.st === "D") - (a.st === "D")); // deletions first
  const endTree = new Map(lsTree(git, run.endLast, changes.map((c) => c.p)).map((e) => [e.path, e]));
  // a submodule entry anywhere in the run's three trees (a file turned into one, or the reverse) is never applied
  const gitlinks = new Set();
  for (const c of [run.base, run.end0, run.endLast]) for (const e of lsTree(git, c, changes.map((x) => x.p))) if (e.mode === "160000") gitlinks.add(e.path);
  const plan = [];
  const skipped = [];
  const setup = [];
  const leftOut = [];
  const hooks = hooksFolder(git);
  for (const { st, p } of changes) {
    const abs = path.join(T, p);
    if (hasDotGit(p)) {
      skipped.push({ path: p, why: "a .git path: git's own state is never applied" });
      continue;
    }
    if ([...gitlinks].some((g) => p === g || p.startsWith(`${g}/`))) {
      skipped.push({ path: p, why: "a submodule (gitlink) entry is never applied" });
      continue;
    }
    const cfgWhy = configPathReason(p, { hooks });
    if (cfgWhy) {
      leftOut.push({ path: p, why: cfgWhy });
      continue;
    }
    if (git(["check-ignore", "-q", "--", p]).status === 0) {
      skipped.push({ path: p, why: "ignored" });
      continue;
    }
    // a folder above it that is a link (or resolves outside the tree) would write outside the repository
    if (!reaches(T, abs)) {
      skipped.push({ path: p, why: LINKED });
      continue;
    }
    const cur = current(abs);
    if (cur.kind === "dir" || cur.kind === "link") {
      skipped.push({ path: p, why: cur.kind === "dir" ? "a folder in your tree" : "a link in your tree" });
      continue;
    }
    const baseForm = wform(git, run.base, p);
    const e0 = wform(git, run.end0, p);
    const eL = st === "D" ? null : wform(git, run.endLast, p);
    const unchanged = cur.hash === (baseForm === null ? "absent" : sha256(baseForm));
    let next;
    if (unchanged) {
      const sameSetup = (baseForm === null && e0 === null) || (baseForm !== null && e0 !== null && baseForm.equals(e0));
      if (sameSetup) next = eL;
      else {
        setup.push(p);
        if (eL === null || baseForm === null) next = eL;
        else {
          next = merge3(git, scratch, baseForm, e0 ?? Buffer.alloc(0), eL);
          if (next === null) {
            skipped.push({ path: p, why: "touched by setup; the merge conflicts" });
            continue;
          }
        }
      }
    } else {
      if (!merge || cur.kind === "absent" || eL === null) {
        skipped.push({ path: p, why: "changed by you" });
        continue;
      }
      next = merge3(git, scratch, fs.readFileSync(abs), e0 ?? Buffer.alloc(0), eL);
      if (next === null) {
        skipped.push({ path: p, why: "changed by you; the merge conflicts or is binary" });
        continue;
      }
    }
    const e = endTree.get(p);
    if (e?.mode === "120000" && next !== null) {
      const bad = unsafeLinkTarget(p, next.toString("utf8"));
      if (bad) {
        skipped.push({ path: p, why: `a link is not applied: ${bad}` });
        continue;
      }
    }
    plan.push({ p, abs, expect: cur.hash, next, mode: e?.mode ?? null, userMode: cur.kind === "file" ? cur.mode & 0o777 : null });
  }
  const pre = snapshotPaths(git, { index: path.join(scratch, "pre.index"), from: "HEAD", parent: "HEAD", paths: plan.map((x) => x.p), message: `pre-apply-${k}` });
  createRef(git, `refs/flows/${run.runId}/pre-apply-${k}`, pre);
  record?.({ k, pre, applied: null, pending: true, written: plan.map(pendingEntry), skipped, leftOut, setup });
  // Each file on its own: one that can't be written (no permission, a busy file, a full disk, a file where a
  // folder is needed, a link) is listed as skipped and the rest go on, so what was written always has a record.
  const written = [];
  for (const x of plan) {
    let ok;
    try {
      if (x.next === null) ok = removeChecked(x.abs, x.expect, T);
      else {
        // an existing file keeps the user's mode; an executable one gains x only for those who can read it
        const fileMode = x.userMode === null ? (x.mode === "100755" ? 0o755 : 0o644) : x.mode === "100755" ? x.userMode | ((x.userMode & 0o444) >> 2) : x.userMode;
        ok = writeChecked(x.abs, x.next, fileMode, x.expect, { symlink: x.mode === "120000", T });
      }
    } catch (e) {
      skipped.push({ path: x.p, why: e?.message === LINKED || e?.message === LINKED_OUT ? e.message : `could not write (${String(e?.code ?? e?.message ?? "error").slice(0, 40)})` });
      continue;
    }
    if (!ok) {
      skipped.push({ path: x.p, why: "changed while applying" });
      continue;
    }
    const now = current(x.abs);
    written.push({ path: x.p, hash: now.hash, mode: x.mode ?? "absent", userMode: x.userMode });
  }
  // Links written in this run can chain (`a -> .`, then `a/..`): once everything is down, each must still land inside the tree.
  for (let i = written.length - 1; i >= 0; i--) {
    const w = written[i];
    if (w.mode !== "120000") continue;
    const abs = path.join(T, w.path);
    let bad = false;
    try {
      bad = fs.lstatSync(abs).isSymbolicLink() && !linkStaysInside(T, abs, fs.readlinkSync(abs));
    } catch {}
    if (bad) {
      fs.rmSync(abs, { force: true });
      written.splice(i, 1);
      skipped.push({ path: w.path, why: LINKED_OUT });
    }
  }
  // The record is made for whatever was written, even if the applied snapshot can't be (undo needs only `pre`).
  let applied = null;
  try {
    applied = snapshotPaths(git, { index: path.join(scratch, "applied.index"), from: pre, parent: pre, paths: written.map((w) => w.path), message: `applied-${k}` });
    createRef(git, `refs/flows/${run.runId}/applied-${k}`, applied);
  } catch (e) {
    skipped.push({ path: "(snapshot)", why: `the applied snapshot could not be made (${String(e?.message ?? e).slice(0, 80)}); undo still works` });
  }
  const runnable = written.map((w) => ({ path: w.path, why: runnableReason(w.path) })).filter((w) => w.why);
  return { k, pre, applied, written, skipped, leftOut, runnable, setup };
}

/** What a planned write will leave behind, known before it is made. A link is a plain file of its text on a host without links (`alt`). */
function pendingEntry(x) {
  const link = x.mode === "120000" && x.next !== null;
  const h = x.next === null ? "absent" : sha256(x.next);
  return { path: x.p, before: x.expect, hash: link ? `link:${h}` : h, ...(link ? { alt: h } : {}), mode: x.mode ?? "absent", userMode: x.userMode };
}

/**
 * Undo apply <k>: each written path whose hash still equals what Apply wrote goes back to its
 * pre-apply version and mode (or is removed when Apply created it); anything else is left and listed. In a
 * `pending` record (Apply was cut short) a file that was never written is as it was: neither restored nor left.
 * → { restored: [path], left: [path] }
 */
export function undoApply(git, runId, record) {
  const T = git.dir;
  const restored = [];
  const left = [];
  const preTree = new Map(lsTree(git, record.pre, record.written.map((w) => w.path)).map((e) => [e.path, e]));
  for (const w of record.written) {
    const abs = path.join(T, w.path);
    const now = current(abs).hash;
    if (record.pending && now === w.before) continue;
    if (hasDotGit(w.path) || !reaches(T, abs) || (now !== w.hash && !(w.alt && now === w.alt))) {
      left.push(w.path);
      continue;
    }
    const e = preTree.get(w.path);
    // the same rules as Apply: no submodule entry, no link out of the tree, comes back from the snapshot
    if (e?.mode === "160000" || w.mode === "160000") {
      left.push(w.path);
      continue;
    }
    let ok = false;
    try {
      if (e?.mode === "120000" && unsafeLinkTarget(w.path, (wform(git, record.pre, w.path) ?? Buffer.alloc(0)).toString("utf8"))) {
        left.push(w.path);
        continue;
      }
      if (!e) ok = removeChecked(abs, now, T);
      else ok = writeChecked(abs, wform(git, record.pre, w.path), e.mode === "120000" ? null : (w.userMode ?? (e.mode === "100755" ? 0o755 : 0o644)), now, { symlink: e.mode === "120000", T });
    } catch {
      ok = false; // not restored: it is listed as left, and the rest go on
    }
    (ok ? restored : left).push(w.path);
  }
  return { restored, left };
}

// Ignored folders and files an install or a build makes again.
const REMADE = /(?:^|\/)(?:node_modules|bower_components|dist|build|out|target|coverage|\.next|\.nuxt|\.svelte-kit|\.turbo|\.parcel-cache|\.cache|\.gradle|__pycache__|\.venv|venv|\.tox|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.eslintcache|\.DS_Store|[^/]+\.(?:pyc|tsbuildinfo))(?:\/|$)/;

/** The workspace's git-ignored paths that nothing makes again: Apply never writes them, so a clean-up would lose them. → [path] (at most 50) */
export function keepIgnored(git) {
  const r = git(["ls-files", "-o", "-i", "--exclude-standard", "--directory", "-z"]);
  if (r.status !== 0) return ["(the ignored files could not be listed)"];
  return r.out.toString("utf8").split("\0").filter((p) => p && !p.startsWith(".flows-meta/") && !REMADE.test(p)).slice(0, 50);
}

// ------------------------------------------------------------------ the bin/ entries

/**
 * `flows-apply <run-id> [--merge] [--unproved]` and `flows-apply --undo <run-id> [--k <n>]` (main thread
 * only; the guard denies it to agents). Refuses unless the run is done/unapplied (or applied, for undo),
 * end-last verifies against the workspace, and the run ended with `--checks pass`. `--unproved` is the
 * typed /flow:apply: the user takes a result whose checks did not pass, or onto another branch. An `answer` an older version
 * recorded in run.json is not read any more.
 */
export async function applyMain(argv, { write = (s) => process.stdout.write(s), env = process.env, root = null } = {}) {
  const { adRoot } = await import("../ad-root.mjs");
  const { findRun } = await import("./state.mjs");
  const { gitRunner, GIT_READ_ONLY, GIT_APPLY_WRITES } = await import("./git.mjs");
  const { verifyTree } = await import("./verify.mjs");
  const out = (o, code = 0) => (write(JSON.stringify(o) + "\n"), code);
  try {
    const undo = argv[0] === "--undo";
    const runId = undo ? argv[1] : argv[0];
    const { file, run } = findRun(root ?? adRoot({ env }), runId);
    const save = (r) => {
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(r, null, 1) + "\n");
      fs.renameSync(tmp, file);
    };
    const git = gitRunner(run.T, { env, allow: [...GIT_READ_ONLY, ...GIT_APPLY_WRITES] });
    if (undo) {
      const i = argv.indexOf("--k");
      const rec = i > 0 ? run.applies.find((a) => a.k === Number(argv[i + 1])) : run.applies.at(-1);
      if (!rec) return out({ ok: false, error: "nothing applied to undo" }, 2);
      if (["running", "preparing"].includes(run.state)) return out({ ok: false, error: `the run is ${run.state}` }, 2);
      const r = undoApply(git, run.runId, rec);
      save({ ...run, applies: run.applies.map((a) => (a.k === rec.k ? { ...a, undone: r } : a)) });
      return out({ ok: true, ...r });
    }
    if (!["done", "unapplied"].includes(run.state)) return out({ ok: false, error: `the run is ${run.state}` }, 2);
    if (run.checks !== "pass" && !argv.includes("--unproved")) return out({ ok: false, held: true, checks: run.checks ?? "not recorded", error: "the run's checks did not pass, so nothing was applied; the result stays in the workspace", workspace: run.W }, 2);
    if (!run.end0 || !run.endLast) return out({ ok: false, error: "the run has no end snapshots" }, 2);
    const cut = run.applies.at(-1);
    if (cut?.pending && !cut.undone) return out({ ok: false, held: true, error: `an earlier Apply of this run was cut short: take it back first (--undo ${run.runId}), then apply again`, workspace: run.W }, 2);
    if (run.headRef && !argv.includes("--unproved")) {
      const now = headRef(git);
      if (now !== run.headRef) return out({ ok: false, held: true, error: `the branch changed since the run began (${run.headRef} then, ${now} now), so nothing was applied; the result stays in the workspace`, workspace: run.W }, 2);
    }
    if (run.workspace !== "critique" && fs.existsSync(run.W)) {
      const v = verifyTree(workspaceRunner(run, run.W, { env }), run.W, run.endLast);
      if (!v.ok) return out({ ok: false, error: "the workspace no longer matches end-last", mismatches: v.mismatches.slice(0, 20) }, 2);
    }
    const k = run.applies.length + 1;
    // the record first: a crash after the first write leaves a `pending` entry that --undo can take back
    const r = applyRun(git, run, { merge: argv.includes("--merge"), k, record: (rec) => save({ ...run, applies: [...run.applies, rec] }) });
    save({ ...run, state: "applied", applies: [...run.applies, r] });
    const ignored = run.workspace !== "critique" && fs.existsSync(run.W) ? keepIgnored(workspaceRunner(run, run.W, { env })) : [];
    return out({ ok: true, k, written: r.written.length, skipped: r.skipped, leftOut: r.leftOut, runnable: r.runnable, setup: r.setup, ignored, ...(r.leftOut.length || r.skipped.length || ignored.length ? { workspace: run.W } : {}) });
  } catch (e) {
    return out({ ok: false, error: String(e?.message ?? e).slice(0, 300) }, 2);
  }
}
