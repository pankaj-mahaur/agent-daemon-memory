// The folder a command runs for: runCli's cwd option, else the process's own. Scoped per call
// (AsyncLocalStorage), so a host runs commands for several folders without process.chdir.

import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";

const scoped = new AsyncLocalStorage();

/** The scoped working folder, or process.cwd(). */
export function workDir() {
  return scoped.getStore() ?? process.cwd();
}

/** Run fn with workDir() = dir (resolved); without dir, fn runs as is. */
export function withWorkDir(dir, fn) {
  return dir ? scoped.run(path.resolve(String(dir)), fn) : fn();
}
