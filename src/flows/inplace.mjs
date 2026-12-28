// In-place runs on the second host: opt-in, the run edits the user's
// tree directly, and undo restores only the files the plan owned. git is only read (where core.hooksPath points).
//
//   flows inplace begin --project <dir> --own <file>…   copy each owned file aside (or note it
//                                                       was absent) → prints the id
//   flows inplace end   --id <id>                      record what the run left in each file
//   flows inplace undo  --id <id>                      put each owned file back, unless it
//                                                       changed after the run (then it's kept)
//
// State: <ad root>/flows/inplace/<id>/{record.json, files/<n>}, under self-protection's flows/**.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { configPathReason, hasDotGit } from "./dotgit.mjs";
import { gitRunner, hooksFolder, must } from "./git.mjs";

const ID = /^ip-\d{8}T\d{6}-[0-9a-f]{6}$/;
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const shaOf = (file) => {
  try {
    return fs.existsSync(file) ? sha(fs.readFileSync(file)) : null;
  } catch {
    return "unreadable";
  }
};
const dirOf = (root, id) => path.join(root, "flows", "inplace", id);

function inside(project, rel) {
  const abs = path.resolve(project, rel);
  const r = path.relative(project, abs);
  if (!r || r.startsWith("..") || path.isAbsolute(r)) return null;
  if (hasDotGit(r)) return null; // git's own state, at any depth: a hook or config written there runs code
  // No symlink on the way out of the project: the real parent must sit inside the real project.
  try {
    const realProject = fs.realpathSync(project);
    let parent = path.dirname(abs);
    while (!fs.existsSync(parent)) parent = path.dirname(parent);
    const rp = path.relative(realProject, fs.realpathSync(parent));
    if (rp.startsWith("..") || path.isAbsolute(rp)) return null;
    if (fs.existsSync(abs) && (fs.lstatSync(abs).isSymbolicLink() || !fs.statSync(abs).isFile())) return null;
  } catch {
    return null;
  }
  return abs;
}

/** The core.hooksPath folder as a path under `project` (which may be a folder inside the repository), or null. */
function hooksUnder(project, env) {
  try {
    const git = gitRunner(project, { env });
    const h = hooksFolder(git);
    if (h === null) return null;
    const rel = path.relative(fs.realpathSync(project), path.join(fs.realpathSync(must(git, ["rev-parse", "--show-toplevel"])), h));
    return rel.startsWith("..") || path.isAbsolute(rel) ? null : rel;
  } catch {
    return null; // no git here: no hooks folder either
  }
}

/** A file that decides what git, a hook runner, an agent, an editor or the shell runs is never owned: it is left out and listed. → { id, leftOut: [{path, why}] } or { error } */
export function begin({ root, project, own, now = new Date(), env = process.env }) {
  if (!project || !path.isAbsolute(project) || !fs.existsSync(project)) return { error: "--project <absolute dir>" };
  if (!own.length) return { error: "--own <file>… (the files the plan owns)" };
  const hooks = hooksUnder(project, env);
  const leftOut = [...new Set(own)].map((rel) => ({ path: rel, why: configPathReason(path.relative(project, path.resolve(project, rel)), { hooks }) })).filter((f) => f.why);
  const take = [...new Set(own)].filter((rel) => !leftOut.some((f) => f.path === rel));
  if (!take.length) return { error: `nothing left to edit: ${leftOut.map((f) => f.why).join("; ")}` };
  const id = `ip-${now.toISOString().replace(/[-:]/g, "").slice(0, 15)}-${crypto.randomBytes(3).toString("hex")}`;
  const dir = dirOf(root, id);
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  const files = [];
  for (const [n, rel] of take.entries()) {
    const abs = inside(project, rel);
    if (!abs) {
      fs.rmSync(dir, { recursive: true, force: true });
      return { error: `${rel} isn't a file inside the project` };
    }
    const existed = fs.existsSync(abs);
    if (existed) fs.copyFileSync(abs, path.join(dir, "files", String(n)));
    files.push({ n, path: path.relative(project, abs).replace(/\\/g, "/"), before: existed ? shaOf(abs) : null, after: undefined });
  }
  fs.writeFileSync(path.join(dir, "record.json"), JSON.stringify({ v: 1, id, project, created: now.toISOString(), ended: null, files }, null, 2) + "\n");
  return { id, leftOut };
}

function load(root, id) {
  if (!ID.test(id ?? "")) return { error: "--id <id from begin>" };
  try {
    return { rec: JSON.parse(fs.readFileSync(path.join(dirOf(root, id), "record.json"), "utf8")) };
  } catch {
    return { error: `no in-place run ${id}` };
  }
}

/** → { changed: [path] } or { error } */
export function end({ root, id, now = new Date() }) {
  const { rec, error } = load(root, id);
  if (error) return { error };
  for (const f of rec.files) f.after = shaOf(path.join(rec.project, f.path));
  rec.ended = now.toISOString();
  fs.writeFileSync(path.join(dirOf(root, id), "record.json"), JSON.stringify(rec, null, 2) + "\n");
  return { changed: rec.files.filter((f) => f.after !== f.before).map((f) => f.path) };
}

/** → { restored: [path], kept: [{path, why}] } or { error } */
export function undo({ root, id }) {
  const { rec, error } = load(root, id);
  if (error) return { error };
  const restored = [];
  const kept = [];
  for (const f of rec.files) {
    const abs = inside(rec.project, f.path);
    if (!abs) {
      kept.push({ path: f.path, why: "it isn't a plain file inside the project now, so it was left as it is" });
      continue;
    }
    const now = shaOf(abs);
    if (now === f.before) continue;
    // Before `end` there is no recorded post-run state, so the file's current bytes can't be told from the
    // user's own later edits: leave it, and say how to go on.
    if (!rec.ended) {
      kept.push({ path: f.path, why: "the run wasn't ended, so this can't tell your later edits from the run's; it was left as it is (run `flows inplace end --id " + id + "` to record the files as they are now, then undo)" });
      continue;
    }
    if (now !== f.after) {
      kept.push({ path: f.path, why: "it changed after the run, so it was left as it is" });
      continue;
    }
    if (f.before === null) fs.rmSync(abs, { force: true });
    else {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.copyFileSync(path.join(dirOf(root, id), "files", String(f.n)), abs);
    }
    restored.push(f.path);
  }
  return { restored, kept };
}

/** `flows inplace <begin|end|undo> …` → exit code */
export function inplaceMain(rest, { out, root, now = new Date() }) {
  const [sub, ...args] = rest;
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  let r;
  if (sub === "begin") {
    const own = [];
    let project;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--project") project = args[++i];
      else if (args[i] === "--own") while (i + 1 < args.length && !args[i + 1].startsWith("--")) own.push(args[++i]);
      else own.push(Symbol("bad"));
    }
    r = own.some((x) => typeof x !== "string") ? { error: "begin --project <dir> --own <file>…" } : begin({ root, project, own, now });
    if (r.id) {
      out(`inplace: ${r.id}`);
      for (const f of r.leftOut) out(`left out ${f.path}: ${f.why}`);
    }
  } else if (sub === "end") {
    r = end({ root, id: opt("--id"), now });
    if (!r.error) out(`inplace: ended; owned files changed: ${r.changed.length ? r.changed.join(", ") : "none"}`);
  } else if (sub === "undo") {
    r = undo({ root, id: opt("--id") });
    if (!r.error) {
      out(`inplace: restored ${r.restored.length}${r.restored.length ? ` (${r.restored.join(", ")})` : ""}`);
      for (const k of r.kept) out(`kept ${k.path}: ${k.why}`);
    }
  } else r = { error: "flows inplace begin|end|undo" };
  if (r.error) out(`flows inplace: ${r.error}`);
  return r.error ? 1 : 0;
}
