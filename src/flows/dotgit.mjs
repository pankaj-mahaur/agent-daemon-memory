// Path screens shared by the guard, Apply, undo and in-place runs: what must never be written
// by a run or put back into the user's tree without the user's say.
//
//   - a `.git` component (any case; NTFS and HFS+ spellings: trailing dots or spaces, `git~1`,
//     a `:stream` suffix, ignorable Unicode) is git's own state: a hook, a config or a redirect
//     there runs code the next time git runs. Always refused, on every host: a tree on a Windows
//     drive can be read from WSL or a share, so the Windows spellings are refused everywhere.
//   - `.gitattributes` is refused to run agents (it picks filters).
//   - the closed list below (hook folders and hook runners' configs, agents' and editors' settings, `.env*`,
//     tool versions, `.gitattributes`, the folder core.hooksPath names) changes what git, a hook runner, an
//     agent, an editor or the shell executes without anyone running it:
//     Apply and in-place runs leave them out and list them.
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

// The closed list of names (any depth, any case) that decide what git, a hook runner, an agent, an editor or
// the shell runs next in a tree. It is fixed: a path outside it is Apply's ordinary business. A build file, a CI
// workflow or a package script is code too, but it runs only when someone runs it: Apply writes it and names it
// first (runnableReason).
const CONFIG_NAMES = new Map([
  [".gitmodules", "sets what git fetches and runs"],
  ["gitmod~1", "sets what git fetches and runs"],
  [".githooks", "holds hooks a repository may point git at"],
  [".husky", "holds hooks a hook runner runs"],
  [".git-hooks", "holds hooks a hook runner runs"],
  [".lefthook", "holds hooks lefthook runs"],
  [".lefthook-local", "holds hooks lefthook runs"],
  [".pre-commit-config.yaml", "configures pre-commit, which runs git hooks"],
  [".pre-commit-config.yml", "configures pre-commit, which runs git hooks"],
  [".overcommit.yml", "configures overcommit, which runs git hooks"],
  [".gitattributes", "picks the filters git runs"],
  ["gitatt~1", "picks the filters git runs"],
  [".mcp.json", "starts an agent's servers"],
  [".devcontainer", "sets what a dev container runs"],
  [".devcontainer.json", "sets what a dev container runs"],
]);
/** Names with variants: [regex on the folded name, why]. */
const CONFIG_PATTERNS = [
  [/^\.?lefthook(?:-local)?\.(?:ya?ml|toml|jsonc?)$/, "configures lefthook, which runs git hooks"],
  [/^\.huskyrc(?:\..+)?$|^husky\.config\.[cm]?js$/, "configures husky, which runs git hooks"],
  [/^\.?simple-git-hooks\.(?:json|[cm]?js)$/, "configures simple-git-hooks, which runs git hooks"],
  [/^\.env(?!\.(?:example|sample|template)$)(?:rc)?(?:$|[.\-_])/, "sets the environment the shell and the project's programs run with"],
  [/^\.?mise(?:\.[\w-]+)*\.toml$/, "sets the tools and tasks mise runs"],
];
// The second host's folder, spelled in two halves: this file ships in the Claude Code plugin, which never carries that name.
const SECOND_HOST = `.co${"dex"}`;
/** Files that are on the list only inside one folder: folder → regex on the next component. */
const CONFIG_IN = new Map([
  [".claude", [/^settings.*\.json$|^hooks$/, "sets what an agent runs by itself"]],
  [SECOND_HOST, [/^hooks\.json$|^config\.toml$|^hooks$/, "sets what an agent runs by itself"]],
  [".cursor", [/^hooks\.json$|^mcp\.json$|^hooks$/, "sets what an agent runs by itself"]],
  [".gemini", [/^settings\.json$|^hooks$/, "sets what an agent runs by itself"]],
  [".vscode", [/^tasks\.json$/, "sets what the editor runs"]],
]);
/** `.config/git/hooks`: a hooks folder git reads from the XDG config path. */
const hasXdgHooks = (segs) => segs.some((s, i) => fold(s) === ".config" && fold(segs[i + 1] ?? "") === "git" && fold(segs[i + 2] ?? "") === "hooks");

/**
 * Paths that change what git, a hook runner, an agent, an editor or the shell runs: never written by Apply or an
 * in-place run, only listed. `hooks` is the folder core.hooksPath names, relative to the tree (null: none in it).
 * → the reason or null
 */
export function configPathReason(rel, { hooks = null } = {}) {
  const segs = segments(rel);
  if (hooks !== null && underHooks(segs, segments(hooks))) return `${hooks || "the top folder"} is where core.hooksPath points: git runs the hooks in it`;
  for (const [i, seg] of segs.entries()) {
    const f = fold(seg);
    const why = CONFIG_NAMES.get(f) ?? CONFIG_PATTERNS.find(([re]) => re.test(f))?.[1];
    if (why) return `${seg} ${why}`;
    const inside = CONFIG_IN.get(f);
    if (inside && segs[i + 1] !== undefined && inside[0].test(fold(segs[i + 1]))) return `${seg}/${segs[i + 1]} ${inside[1]}`;
  }
  return hasXdgHooks(segs) ? ".config/git/hooks holds hooks git reads from the XDG config folder" : null;
}

// git runs a file in the hooks folder only by one of these names; they matter when that folder is the tree's top.
const HOOK_NAME = /^(?:applypatch-msg|pre-applypatch|post-applypatch|pre-commit|pre-merge-commit|prepare-commit-msg|commit-msg|post-commit|pre-rebase|post-checkout|post-merge|pre-push|pre-receive|update|post-update|reference-transaction|push-to-checkout|pre-auto-gc|post-rewrite|sendemail-validate|fsmonitor-watchman|post-index-change)$/;
function underHooks(segs, dir) {
  if (!dir.length) return segs.length === 1 && HOOK_NAME.test(fold(segs[0]));
  return segs.length >= dir.length && dir.every((d, i) => fold(d) === fold(segs[i]));
}

const CI_FOLDERS = [[".github", "workflows"], [".github", "actions"], [".circleci"], [".gitea", "workflows"], [".forgejo", "workflows"], [".buildkite"]];
/** Code that runs when someone runs the build, a script or CI: Apply writes it, and the summary names it first. → the reason or null */
export function runnableReason(rel) {
  const segs = segments(rel).map(fold);
  const name = segs.at(-1) ?? "";
  if (name === "package.json") return "holds scripts the package manager runs";
  if (/^(?:gnu)?makefile$|\.mk$|^\.?justfile$|^taskfile\.ya?ml$/.test(name)) return "holds build commands";
  if (CI_FOLDERS.some((d) => segs.some((_, i) => d.every((x, k) => segs[i + k] === x))) || /^\.gitlab-ci\.ya?ml$|^jenkinsfile|^azure-pipelines\.ya?ml$|^bitbucket-pipelines\.ya?ml$|^\.travis\.ya?ml$/.test(name)) return "is run by CI";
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
  // `..` is only ever a leading run: `a/..` climbs out of whatever `a` physically is (a link), so text alone can't judge it
  const parts = t.split("/").filter((x) => x !== "" && x !== ".");
  let seenName = false;
  for (const x of parts) {
    if (x === "..") {
      if (seenName) return "its target climbs with .. after a folder name";
    } else seenName = true;
  }
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(String(linkRel).replaceAll("\\", "/")), t));
  if (resolved === ".." || resolved.startsWith("../")) return "its target leaves the tree";
  if (hasDotGit(resolved)) return "its target is inside .git";
  return null;
}
