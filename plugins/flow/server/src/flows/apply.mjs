// Apply and undo.
// `flows-apply <run-id>` in the plugin's scripts/ runs this on the main thread after the user picked
// Apply. It is the package's one git-write path: pre-apply-<k> and applied-<k> snapshots on a
// temp index and create-only refs, plus the user's files, each written check → temp → re-check →
// rename. The user's index and stash are never touched; ignored paths, folders and links in the
// user's tree are skipped; a user-changed file is skipped unless the user chose "merge".
//
// Working-tree forms come from `git cat-file --filters`, so core.autocrlf round-trips. On hosts
// without symlinks (Git for Windows, core.symlinks=false) a 120000 entry is written as a plain
// file holding the link text, the way git itself checks it out; where core.filemode=false the
// run carries no mode changes and Apply keeps the user's file mode.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { configPathReason, hasDotGit, unsafeLinkTarget } from "./dotgit.mjs";
import { must, workspaceRunner } from "./git.mjs";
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
 * @param opts { merge: false, k, confirmConfig: [] } — `confirmConfig`: the paths the user said yes to
 *   (a list; `true` = whatever is asked). A run that holds a path of dotgit.mjs's closed config list writes
 *   nothing and throws an error whose `needsConfirm` lists them, unless `confirmConfig` is exactly that list
 * → { k, pre, applied, written: [{path, hash, mode}], skipped: [{path, why}], setup: [path] }
 *
 * Never written, whatever the run holds: any path with a `.git` component (git's own state), a
 * submodule entry (mode 160000, or a file that became one), a link whose target is absolute or
 * leaves the tree.
 */
export function applyRun(git, run, { merge = false, k = 1, confirmConfig = [] } = {}) {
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
  const needsConfirm = [];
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
    const cfgWhy = configPathReason(p);
    if (cfgWhy) needsConfirm.push({ path: p, why: cfgWhy });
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
  if (needsConfirm.length && confirmConfig !== true) {
    // the yes must be to exactly this list: one that was asked about an earlier run, or an earlier diff, doesn't cover it
    const asked = [...(Array.isArray(confirmConfig) ? confirmConfig : [])].sort();
    const now = needsConfirm.map((c) => c.path).sort();
    if (asked.length !== now.length || asked.some((a, i) => a !== now[i])) {
      const e = new Error(`the run changes files that set what git, a hook runner or the shell runs (${now.join(", ")}); nothing was applied`);
      e.needsConfirm = needsConfirm;
      throw e;
    }
  }
  const pre = snapshotPaths(git, { index: path.join(scratch, "pre.index"), from: "HEAD", parent: "HEAD", paths: plan.map((x) => x.p), message: `pre-apply-${k}` });
  createRef(git, `refs/flows/${run.runId}/pre-apply-${k}`, pre);
  // Each file on its own: one that can't be written (no permission, a busy file, a full disk, a file where a
  // folder is needed, a link) is listed as skipped and the rest go on, so what was written always has a record.
  const written = [];
  for (const x of plan) {
    let ok;
    try {
      if (x.next === null) ok = removeChecked(x.abs, x.expect, T);
      else {
        const fileMode = x.mode === "100755" ? 0o755 : (x.userMode ?? 0o644);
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
    written.push({ path: x.p, hash: now.hash, mode: x.mode ?? "absent" });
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
  return { k, pre, applied, written, skipped, setup };
}

/**
 * Undo apply <k>: each written path whose hash still equals what Apply wrote goes back to its
 * pre-apply version (or is removed when Apply created it); anything else is left and listed.
 * → { restored: [path], left: [path] }
 */
export function undoApply(git, runId, record) {
  const T = git.dir;
  const restored = [];
  const left = [];
  const preTree = new Map(lsTree(git, record.pre, record.written.map((w) => w.path)).map((e) => [e.path, e]));
  for (const w of record.written) {
    const abs = path.join(T, w.path);
    if (hasDotGit(w.path) || !reaches(T, abs) || current(abs).hash !== w.hash) {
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
      if (!e) ok = removeChecked(abs, w.hash, T);
      else ok = writeChecked(abs, wform(git, record.pre, w.path), e.mode === "100755" ? 0o755 : e.mode === "100644" ? 0o644 : null, w.hash, { symlink: e.mode === "120000", T });
    } catch {
      ok = false; // not restored: it is listed as left, and the rest go on
    }
    (ok ? restored : left).push(w.path);
  }
  return { restored, left };
}

/** The user's recorded yes to config paths (`flows state answer --confirm-path`), only when its hash still matches its list. */
export const confirmHash = (paths) => sha256(Buffer.from([...paths].sort().join("\0"), "utf8"));
function confirmedPaths(answer) {
  const c = answer?.confirmConfig;
  if (!c || !Array.isArray(c.paths) || !c.paths.every((p) => typeof p === "string")) return [];
  return c.hash === confirmHash(c.paths) ? c.paths : [];
}

// ------------------------------------------------------------------ the bin/ entries

/**
 * `flows-apply <run-id> [--merge]` and `flows-apply --undo <run-id> [--k <n>]` (main thread only;
 * the guard denies it to agents). Refuses unless the run is done/unapplied (or applied, for undo),
 * end-last verifies against the workspace, and the user's end-dialog answer was recorded.
 */
export async function applyMain(argv, { write = (s) => process.stdout.write(s), env = process.env } = {}) {
  const { adRoot } = await import("../ad-root.mjs");
  const { findRun } = await import("./state.mjs");
  const { gitRunner, GIT_READ_ONLY, GIT_APPLY_WRITES } = await import("./git.mjs");
  const { verifyTree } = await import("./verify.mjs");
  const out = (o, code = 0) => (write(JSON.stringify(o) + "\n"), code);
  try {
    const undo = argv[0] === "--undo";
    const runId = undo ? argv[1] : argv[0];
    const { file, run } = findRun(adRoot({ env }), runId);
    const save = (r) => fs.writeFileSync(file, JSON.stringify(r, null, 1) + "\n");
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
    if (!run.answer || !["apply", "apply-merge"].includes(run.answer.choice)) return out({ ok: false, error: "no recorded Apply answer for this run" }, 2);
    if (!run.end0 || !run.endLast) return out({ ok: false, error: "the run has no end snapshots" }, 2);
    if (run.workspace !== "critique" && fs.existsSync(run.W)) {
      const v = verifyTree(workspaceRunner(run, run.W, { env }), run.W, run.endLast);
      if (!v.ok) return out({ ok: false, error: "the workspace no longer matches end-last", mismatches: v.mismatches.slice(0, 20) }, 2);
    }
    const k = run.applies.length + 1;
    const r = applyRun(git, run, { merge: run.answer.choice === "apply-merge" || argv.includes("--merge"), k, confirmConfig: confirmedPaths(run.answer) });
    save({ ...run, state: "applied", applies: [...run.applies, r] });
    return out({ ok: true, k, written: r.written.length, skipped: r.skipped, setup: r.setup });
  } catch (e) {
    if (e?.needsConfirm) return out({ ok: false, error: String(e.message).slice(0, 300), needsConfirm: e.needsConfirm, hint: "show the user these paths; only if they say yes, record it (flows state answer --run <id> --choice apply --confirm-path <path> for each, exactly these), then run flows-apply again" }, 2);
    return out({ ok: false, error: String(e?.message ?? e).slice(0, 300) }, 2);
  }
}
