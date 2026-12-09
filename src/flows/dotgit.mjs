// Path screens shared by the guard, Apply, undo and in-place runs: what must never be written
// by a run or put back into the user's tree without the user's say.
//
//   - a `.git` component (any case; NTFS and HFS+ spellings: trailing dots or spaces, `git~1`,
//     a `:stream` suffix, ignorable Unicode) is git's own state: a hook, a config or a redirect
//     there runs code the next time git runs. Always refused, on every host: a tree on a Windows
//     drive can be read from WSL or a share, so the Windows spellings are refused everywhere.
//   - `.gitattributes` is refused to run agents (it picks filters).
//   - `.gitmodules`, `.githooks` and `.husky` change what git or a hook runner executes: Apply
//     writes them only when the user confirmed that.
//   - a link (mode 120000) whose target is absolute or leaves the tree.

import path from "node:path";

// HFS+ ignores these code points when it compares names (git's is_hfs_dotgit).
const IGNORABLE = /[‌‍‎‏‪-‮⁪-⁯﻿]/g;

/** One path component as a file system would compare it: no ignorable code points, no `:stream`, no trailing dots or spaces, lower case. */
function fold(seg) {
  let s = String(seg).replace(IGNORABLE, "");
  const colon = s.indexOf(":");
  if (colon >= 0) s = s.slice(0, colon);
  return s.replace(/[. ]+$/, "").toLowerCase();
}

export const segments = (rel) => String(rel).split(/[\\/]+/).filter((s) => s !== "" && s !== ".");

/** Is this one component git's own folder (`.git`, `git~1`, and their file-system spellings)? */
export const isDotGitSegment = (seg) => {
  const f = fold(seg);
  return f === ".git" || f === "git~1";
};

/** Does any component of `rel` name git's folder? */
export const hasDotGit = (rel) => segments(rel).some(isDotGitSegment);

/** Is the last component `.gitattributes` (or its 8.3 short name)? */
export const isGitattributes = (rel) => {
  const f = fold(segments(rel).at(-1) ?? "");
  return f === ".gitattributes" || f === "gitatt~1";
};

/** Paths that change what git or a hook runner runs: written by Apply only on the user's confirmation. → the reason or null */
export function configPathReason(rel) {
  for (const seg of segments(rel)) {
    const f = fold(seg);
    if (f === ".gitmodules" || f === "gitmod~1") return ".gitmodules sets what git fetches and runs";
    if (f === ".githooks") return ".githooks holds hooks a repository may point git at";
    if (f === ".husky") return ".husky holds hooks a hook runner runs";
  }
  return null;
}

/**
 * Is a link's target one Apply must not create? `linkRel` is the link's own path in the tree
 * (forward slashes); `target` its text. → the reason or null.
 */
export function unsafeLinkTarget(linkRel, target) {
  if (typeof target !== "string" || target === "") return "its target is empty";
  if (/[\0\n\r]/.test(target)) return "its target holds a control character";
  if (target.startsWith("/") || target.startsWith("\\") || /^[A-Za-z]:/.test(target)) return "its target is an absolute path";
  const t = target.replaceAll("\\", "/");
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(String(linkRel).replaceAll("\\", "/")), t));
  if (resolved === ".." || resolved.startsWith("../")) return "its target leaves the tree";
  if (hasDotGit(resolved)) return "its target is inside .git";
  return null;
}
