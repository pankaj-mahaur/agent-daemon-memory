// `flows status --allow`: the allow-rule paste block. Narrow rules only: the run's git lines as exact templates in
// the `git -C` form with a mid-pattern wildcard (never `cd … && git`, which no rule can lift,
// and never a prefix rule that would allow anything after `env GIT_INDEX_FILE=…`), one
// `Workflow(flow:<preset>-run)` rule per PRESETS entry, the bare-name rule for the plugin's
// read-only bin/ command, and in default mode the one Edit/Write path pair for the workspaces. The run-state and Apply lines are in
// it too, by the plugin's absolute path: a run applies its own result once its checks pass, and the guard keeps
// both from run agents. Nothing for protected paths (they can't be pre-approved).
//
// F1c's `flows status` (runtime/src/flows/cli.mjs, another lane) calls pasteBlock(); until it
// lands, the plugin's server prints it: node server/flows.mjs status --allow --project <dir>.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIFF_FLAGS, IDENTITY, META_DIR } from "./templates.mjs";

export const PRESETS = Object.freeze(["build", "iterate", "critique", "parallel", "fix", "project"]);
/** The plugin prefix (render-claude.mjs PREFIX; a test keeps them equal). */
export const PREFIX = "flow";

/** T in the form a rule takes: forward slashes, and `//c/…` for a Windows drive in path rules. */
const fwd = (T) => T.replaceAll("\\", "/").replace(/\/+$/, "");
const pathRule = (T) => {
  const f = fwd(T);
  const m = /^([A-Za-z]):\/(.*)$/.exec(f);
  return m ? `//${m[1].toLowerCase()}/${m[2]}` : `/${f}`;
};

/**
 * The installed plugin's folder, for the rules that run its own files: `CLAUDE_PLUGIN_ROOT` when
 * the host set it, else the folder this file sits in (`<root>/server/src/flows`), when `<root>/server/flows.mjs`
 * is there. → the absolute path (forward slashes) or null (a source checkout: those rules are left out).
 */
export function pluginRootOf({ env = process.env, here = path.dirname(fileURLToPath(import.meta.url)) } = {}) {
  const ok = (r) => typeof r === "string" && path.isAbsolute(r) && !/["\n\r*?]/.test(r) && fs.existsSync(path.join(r, "server", "flows.mjs"));
  const cand = [env.CLAUDE_PLUGIN_ROOT, path.resolve(here, "..", "..", "..")].find(ok);
  return cand ? fwd(cand) : null;
}

/**
 * The paste block's rules for the project's top folder `T`.
 * @param {{ T: string, mode?: "default"|"acceptEdits", checks?: string[], root?: string }} o
 *   `root` is the ad root (base.index lives in its flows/runs folder); `checks` the saved checks;
 *   `pluginRoot` the installed plugin's folder (the absolute path goes into the second-opinion,
 *   pointer-check, state and Apply rules; null leaves those out, never a wildcard-prefix rule).
 * → { rules: string[], text: string }
 */
export function pasteBlock({ T, mode = "default", checks = [], root = null, pluginRoot = pluginRootOf() }) {
  const t = fwd(T);
  if (/["\n\r]/.test(t)) throw new Error("a project path with quotes or newlines can't be put in a rule");
  const W = `${t}/.claude/worktrees/flows-*`;
  const idx = `${W}/${META_DIR}/*.index`;
  const gitW = `git -C "${W}"`;
  const rules = [
    // run agents: the snapshot (templates.mjs snapshotLines), run.diff, status and the integrator
    `Bash(env GIT_INDEX_FILE="${idx}" ${gitW} read-tree HEAD)`,
    `Bash(env GIT_INDEX_FILE="${idx}" ${gitW} add -A -- ':/' ':(exclude,literal)${META_DIR}')`,
    `Bash(env GIT_INDEX_FILE="${idx}" ${gitW} write-tree)`,
    `Bash(${gitW} ${IDENTITY.join(" ")} commit-tree -p * -m * *)`,
    `Bash(${gitW} update-ref --create-reflog refs/flows/* * "")`,
    `Bash(${gitW} diff ${DIFF_FLAGS.join(" ")} * > "${W}/${META_DIR}/run.diff")`,
    `Bash(${gitW} status --porcelain)`,
    `Bash(${gitW} add -- *)`,
    `Bash(${gitW} apply --3way --whitespace=nowarn *)`,
  ];
  if (root) {
    // the main thread's base snapshot and workspace (templates.mjs baseLines)
    const bidx = `${fwd(root)}/flows/runs/*/*/base.index`;
    rules.push(
      `Bash(env GIT_INDEX_FILE="${bidx}" git -C "${t}" add -A -- ':/' *)`,
      `Bash(env GIT_INDEX_FILE="${bidx}" git -C "${t}" write-tree)`,
      `Bash(git -C "${t}" ${IDENTITY.join(" ")} commit-tree -p HEAD -m base *)`,
      `Bash(git -C "${t}" update-ref --create-reflog refs/flows/* * "")`,
      `Bash(git -C "${t}" -c core.hooksPath="${fwd(root)}/flows/runs/*/empty-hooks" worktree add --detach "${W}" *)`
    );
  }
  for (const c of checks) {
    // a saved check becomes an exact rule: plain words only, no shell operator, quote, `$`, `*` or glob that
    // could let the rule match more than the command the user saved
    if (typeof c !== "string" || !c || c.length > 200 || !/^[\w@%+=:,./ -]+$/.test(c) || c.includes("..")) continue;
    rules.push(`Bash(cd "${W}" && ${c})`);
  }
  // F7: critique's second opinion, only with the diff and lens files from a run's meta folder (it does nothing while the user's setting is off).
  // They name the plugin's own files by its absolute path: a `*/` prefix would match any file of that name anywhere.
  if (pluginRoot) {
    rules.push(`Bash(node "${pluginRoot}/server/flows.mjs" second-opinion run --from claude --diff "${W}/${META_DIR}/*" --lens "${W}/${META_DIR}/*")`);
    rules.push(`Bash("${pluginRoot}/scripts/flows-pointer-check" --run *)`, `Bash(node "${pluginRoot}/server/flows.mjs" state *)`, `Bash("${pluginRoot}/scripts/flows-apply" *)`);
  }
  rules.push(...PRESETS.map((p) => `Workflow(${PREFIX}:${p}-run)`));
  if (mode === "default") rules.push(`Edit(${pathRule(t)}/.claude/worktrees/**)`, `Write(${pathRule(t)}/.claude/worktrees/**)`);
  const text = [
    `# flows allow rules for ${t} (${mode === "default" ? "default mode" : "acceptEdits mode"})`,
    "# Paste into .claude/settings.local.json under permissions.allow. They cover the run's own",
    "# snapshot lines (one git -C line per step), its workflows, its workspaces and",
    "# its Apply (only after the run's checks passed, with an undo point).",
    JSON.stringify({ permissions: { allow: rules } }, null, 2),
  ].join("\n");
  return { rules, text };
}

/** `status --allow --project <dir> [--mode default|acceptEdits] [--root <ad root>]` → exit code */
export function statusAllowMain(args, { write = (s) => process.stdout.write(s), cwd = process.cwd() } = {}) {
  const opt = (n) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (!args.includes("--allow")) {
    write("flows-status: error only --allow is served here (the full status is the flows CLI's)\n");
    return 2;
  }
  const mode = opt("--mode") ?? "default";
  if (!["default", "acceptEdits"].includes(mode)) {
    write("flows-status: error --mode default|acceptEdits\n");
    return 2;
  }
  try {
    const T = path.resolve(cwd, opt("--project") ?? ".");
    write(pasteBlock({ T, mode, root: opt("--root") ?? null }).text + "\n");
    return 0;
  } catch (e) {
    write(`flows-status: error ${e.message}\n`);
    return 2;
  }
}
