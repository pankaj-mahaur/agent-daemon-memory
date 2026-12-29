// Fixtures for the project map's tests (plugin-packs-2, M1): a real git repository with a few tracked files and an ad root of its own.
// Nothing here touches the real home: every path is under a temp folder, and the env names its own AD_ROOT
// (honoured under node's test runner only).

import fs from "node:fs";
import path from "node:path";
import { cleanup, git, tmpDir } from "./verify-fixtures.mjs";
import { ensureSealKey } from "../src/security/user-seal.mjs";
import { assertFakeHome } from "./real-home-guard.mjs";

export { cleanup, git };

export const FILES = {
  "src/hooks/dispatch.mjs": "export const a = 1;\n",
  "src/hooks/routes.mjs": "export const b = 2;\n",
  "src/wrapup/apply.mjs": "export const c = 3;\n",
  "bin/cli.mjs": "#!/usr/bin/env node\n",
  "README.md": "# demo\n",
};

/** A git repo (committed) with FILES and an empty docs/ folder, plus an ad root with the user's signing key. → { cwd, root, env, userEnv } */
export function repo(extra = {}) {
  const base = tmpDir("ad-map-");
  const cwd = path.join(base, "proj");
  const root = path.join(base, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(path.join(cwd, "docs"), { recursive: true });
  for (const [rel, text] of Object.entries({ ...FILES, ...extra })) {
    fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
    fs.writeFileSync(path.join(cwd, rel), text);
  }
  fs.writeFileSync(path.join(cwd, "docs", ".gitkeep"), "");
  git(cwd, ["init", "-q", "-b", "main"]);
  git(cwd, ["add", "-A"]);
  git(cwd, ["commit", "-q", "-m", "base"]);
  ensureSealKey(root);
  // The process's own home follows (the root named by AD_ROOT is then the account's default root, which an agent's shell honours too): code
  // that asks adRoot() with no argument lands here as well.
  Object.assign(process.env, { HOME: base, USERPROFILE: base, AD_ROOT: root });
  assertFakeHome("the map tests");
  // The env a user's own terminal has: no agent-shell marker. (The agent's shell sets AD_TOOL_SHELL; a test that needs it sets it itself.)
  const env = { ...process.env, AD_ROOT: root };
  delete env.AD_TOOL_SHELL;
  return { cwd, root, env, agentEnv: { ...env, AD_TOOL_SHELL: "1" } };
}

export const MAP_TEXT = [
  "# Demo architecture",
  "",
  "<!-- map:section id=modules anchors=src/hooks/,src/wrapup/ -->",
  "## Modules",
  "",
  "Two engines share one repository.",
  "- Hooks: the dispatcher routes every event (`src/hooks/dispatch.mjs`).",
  "- Wrap-up: proposals are applied only by the user's review (`src/wrapup/apply.mjs`).",
  "",
  "<!-- map:section id=entry-points anchors=bin/cli.mjs -->",
  "## Entry points",
  "",
  "- The command line starts at `bin/cli.mjs`.",
  "",
].join("\n");

export const writeDoc = (cwd, text, rel = "docs/architecture.md") => {
  fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
  fs.writeFileSync(path.join(cwd, rel), text);
};

/** Commit everything that is there (so a doc is a tracked file, as a real project's would be). */
export const commitAll = (cwd, msg = "more") => {
  git(cwd, ["add", "-A"]);
  git(cwd, ["commit", "-q", "-m", msg]);
};
