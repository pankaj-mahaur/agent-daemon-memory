// Who is running this package, and where its state lives: one injected context.
//
// The package never guesses its identity from where its files sit on disk (a copy in a
// project's node_modules behaves exactly as one run from npx or a global install). The
// default context is the standalone product; a host app (ad) injects its own with
// setDefaultContext() before it calls in, or passes one explicitly.

import { AsyncLocalStorage } from "node:async_hooks";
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
 * @param {{ paths?: string[], words?: { cliFiles?: string[] } }} [o.protect]  Extra code folders and entry files of the host app (kept for callers; nothing guards them any more).
 * @param {string[]} [o.excludeRoots]  More folders never valid as a project (this package's always is).
 * @param {boolean} [o.allowProjectInstall]  A host that installs from its own project copy on purpose.
 */
export function createContext({ appId = "standalone", root, home, env, protect = {}, excludeRoots, packageRoot = PACKAGE_ROOT, allowProjectInstall = false } = {}) {
  if (!APP_IDS.includes(appId)) throw new Error(`unknown appId ${appId}`);
  const ctxEnv = env ?? process.env;
  const ctxHome = home ?? os.homedir();
  const ad = appId === "ad";
  return Object.freeze({
    appId,
    get root() {
      return root ?? adRoot({ env: ctxEnv, homedir: () => ctxHome });
    },
    packageRoot,
    /** The standalone product's commands are the pinned npx package; ad's are its own CLI. */
    viaLauncher: !ad,
    allowProjectInstall: allowProjectInstall === true,
    protect: Object.freeze({
      paths: Object.freeze([packageRoot, ...(protect.paths ?? [])]),
      words: Object.freeze({ cliFiles: Object.freeze([...new Set([...BASE_CLI_FILES, ...(protect.words?.cliFiles ?? [])])]) }),
    }),
    excludeRoots: Object.freeze([packageRoot, ...(excludeRoots ?? [])]),
  });
}

let current = null;
const scoped = new AsyncLocalStorage();

/** The context in force: withContext's, else the injected default, else the standalone product's. */
export function getContext() {
  return scoped.getStore() ?? (current ??= createContext());
}

/** Inject the context for this process (a host app does this once, before calling in). null resets. */
export function setDefaultContext(ctx) {
  current = ctx ?? null;
  return getContext();
}

/** Run fn with ctx in force for its whole async call tree (concurrent callers don't see it). */
export function withContext(ctx, fn) {
  return scoped.run(ctx, fn);
}
