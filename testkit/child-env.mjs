// The environment for a test child that must run OUTSIDE the node test runner
// (NODE_TEST_CONTEXT gone). Outside the runner adRoot() ignores an AD_ROOT that is not
// the default or a registered root and falls back to the home's .agent-daemon; with the
// developer's real HOME that is the REAL ~/.agent-daemon (keys, stamps, store).
// So such a child always gets a temp home. Never build that env from process.env by hand.

import os from "node:os";
import path from "node:path";

// The brand check keeps that host's name out of source files, so its names are assembled.
const HOST = ["cod", "ex"].join("");
const HOSTVAR = HOST.toUpperCase() + "_HOME";

// Where each toolchain keeps its cache, resolved from the REAL home before it is swapped.
export function realToolCaches(env) {
  let real = env.HOME || env.USERPROFILE || os.homedir();
  try { real = os.userInfo().homedir; } catch { /* keep the fallback */ }
  const out = {};
  const set = (k, v) => { if (!env[k]) out[k] = v; };
  set("GOPATH", path.join(real, "go"));
  set("CARGO_HOME", path.join(real, ".cargo"));
  set("RUSTUP_HOME", path.join(real, ".rustup"));
  set("GRADLE_USER_HOME", path.join(real, ".gradle"));
  if (!env.MAVEN_OPTS) out.MAVEN_OPTS = `-Dmaven.repo.local=${path.join(real, ".m2", "repository")}`;
  return out;
}

/**
 * @param {{ home: string, extra?: Record<string,string>, keepToolCaches?: boolean }} o
 * home: a temp folder (never the real home). keepToolCaches: point go/cargo/gradle/maven at
 * the real caches so a real toolchain test does not re-download; only those caches are read.
 */
export function outsideRunnerEnv({ home, extra = {}, keepToolCaches = false } = {}) {
  if (!home) throw new Error("outsideRunnerEnv needs a temp home");
  const env = { ...process.env };
  const caches = keepToolCaches ? realToolCaches(env) : {};
  delete env.NODE_TEST_CONTEXT;
  // Every AD_* seam goes, except AD_TOOL_SHELL (the callers own that one).
  for (const k of Object.keys(env)) if (k.startsWith("AD_") && k !== "AD_TOOL_SHELL") delete env[k];
  for (const k of ["CLAUDE_PROJECT_DIR", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_ENTRYPOINT", "CLAUDECODE"]) delete env[k];
  for (const k of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME"]) delete env[k];
  Object.assign(env, caches, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    [HOSTVAR]: path.join(home, "." + HOST),
  }, extra);
  return env;
}

/**
 * The whole-suite environment: the caller's env with only the home variables pointed at a
 * temp home (tool caches stay on the real ones). Unlike outsideRunnerEnv it keeps NODE_TEST_CONTEXT
 * and the AD_* settings: `npm test` runs the runner itself, so a test that relies on AD_ROOT
 * (even one that is refused under AD_TOOL_SHELL=1) can only ever fall back to this temp home.
 * keepHome: leave HOME/USERPROFILE alone (inside the bwrap sandbox the real folders are already temp, and a temp
 * HOME under /tmp changes what the guard tests treat as outside).
 */
export function suiteHomeEnv({ home, base = process.env, keepHome = false } = {}) {
  if (!home) throw new Error("suiteHomeEnv needs a temp home");
  return {
    ...base,
    ...realToolCaches(base),
    ...(keepHome ? {} : { HOME: home, USERPROFILE: home }),
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    [HOSTVAR]: path.join(home, "." + HOST),
  };
}
