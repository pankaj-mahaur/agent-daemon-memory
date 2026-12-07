// Who is running this package, and where its state lives: one injected context.
//
// The package never guesses its identity from where its files sit on disk (a copy in a
// project's node_modules behaves exactly as one run from npx or a global install). The
// default context is the standalone product; a host app (ad) injects its own with
// setDefaultContext() before it calls in, or passes one explicitly.

import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adRoot } from "../ad-root.mjs";

/** This package's own folder (the one holding package.json): protected, never a project. */
export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const APP_IDS = Object.freeze(["standalone", "ad"]);

/** Entry files every app runs from: the package's own CLI. */
const BASE_CLI_FILES = Object.freeze(["cli.mjs"]);

/**
 * @param {object} [o]
 * @param {"standalone"|"ad"} [o.appId]  "ad" only when a caller injects it.
 * @param {string} [o.root]  The state root (default: AD_ROOT or ~/.agent-daemon).
 * @param {string} [o.home]
 * @param {Record<string,string|undefined>} [o.env]
 * @param {string} [o.platform]
 * @param {(event: string) => string} [o.hookCommand]  How a host entry starts a hook event.
 * @param {{ paths?: string[], words?: { cliFiles?: string[] } }} [o.protect]  Extra code folders and entry files self-protect guards.
 * @param {string[]} [o.excludeRoots]  Folders never valid as a project (default: this package's).
 */
export function createContext({ appId = "standalone", root, home, env, platform, hookCommand, protect = {}, excludeRoots, packageRoot = PACKAGE_ROOT } = {}) {
  if (!APP_IDS.includes(appId)) throw new Error(`unknown appId ${appId}`);
  const ctxEnv = env ?? process.env;
  const ctxHome = home ?? os.homedir();
  const ad = appId === "ad";
  return Object.freeze({
    appId,
    env: ctxEnv,
    home: ctxHome,
    platform: platform ?? process.platform,
    get root() {
      return root ?? adRoot({ env: ctxEnv, homedir: () => ctxHome });
    },
    packageRoot,
    /** The standalone product's commands are the pinned npx package; ad's are its own CLI. */
    viaLauncher: !ad,
    hookCommand: hookCommand ?? null,
    protect: Object.freeze({
      paths: Object.freeze([packageRoot, ...(protect.paths ?? [])]),
      words: Object.freeze({ cliFiles: Object.freeze([...new Set([...BASE_CLI_FILES, ...(protect.words?.cliFiles ?? [])])]) }),
    }),
    excludeRoots: Object.freeze(excludeRoots ?? [packageRoot]),
  });
}

let current = null;

/** The context in force: the injected one, else the standalone product's. */
export function getContext() {
  return (current ??= createContext());
}

/** Inject the context for this process (a host app does this once, before calling in). null resets. */
export function setDefaultContext(ctx) {
  current = ctx ?? null;
  return getContext();
}

/** Run fn with ctx in force, then restore the previous one (sync or async fn). */
export async function withContext(ctx, fn) {
  const prev = current;
  current = ctx;
  try {
    return await fn();
  } finally {
    current = prev;
  }
}
