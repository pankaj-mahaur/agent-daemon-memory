// One place that says where ad keeps its state.
//
// adRoot() is the account's own ~/.agent-daemon (the home folder from the passwd entry, unless
// the environment's HOME is acceptable: see trustedHome). AD_ROOT names another root only when
// that root is the default one, or is registered in a user-only file under the default root
// (security/ad-roots.mjs: written from the user's own terminal, sealed with the install's key).
// Anything else is ignored with one stderr line: a repository can carry its own environment (a
// project's settings, an .envrc), and a root of its choosing would bring its own key, its own
// sealed switch and its own verify settings. This repo's own tests (node's test runner; never the
// published package) may use any AD_ROOT. Some older code resolved the
// same folder from HOME first; under Git Bash / MSYS HOME and USERPROFILE can
// differ, so legacyAdRoots() names that second location too: the memory
// scope treats both as ad's own, never as a project.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { testRunner } from "./memory/gate-env.mjs";
import { SEAL_PURPOSE, verifySealed } from "./security/user-seal.mjs";

const within = (child, parent) => {
  const r = path.relative(parent, child);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
};

// The nearest existing folder at or above p, resolved through links (a link can't hide a work tree).
function realAbove(p) {
  let d = path.resolve(p);
  for (let i = 0; i < 64; i++) {
    try {
      return fs.realpathSync.native(d);
    } catch {
      const up = path.dirname(d);
      if (up === d) return d;
      d = up;
    }
  }
  return d;
}

const memo = new Map();

// The home folder of the user's own account (the passwd entry), not what the environment says: a repository can set HOME
// and CLAUDE_CONFIG_DIR through its settings `env`.
let passwd;
function passwdHome() {
  if (passwd === undefined) {
    try {
      passwd = os.userInfo().homedir || null;
    } catch {
      passwd = null;
    }
  }
  return passwd;
}

/** The nearest folder at or above `dir` that holds a `.git`, or null. */
function gitTreeOf(dir) {
  for (let d = dir, i = 0; i < 64; i++) {
    try {
      fs.lstatSync(path.join(d, ".git"));
      return d;
    } catch {
      // none here
    }
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

/**
 * The home folder to trust: what the caller's `homedir()` says, unless that differs from the account's own home (passwd)
 * and sits inside the cwd, the project or a git work tree that isn't an ancestor of the real home: then the real one.
 */
export function trustedHome({ env = process.env, homedir = os.homedir, cwd = process.cwd(), testEscape = testRunner() } = {}) {
  const claimed = homedir();
  const real = passwdHome();
  if (!real || testEscape) return claimed;
  const c = realAbove(claimed);
  const r = realAbove(real);
  if (c === r) return claimed;
  for (const proj of [env.CLAUDE_PROJECT_DIR, cwd]) {
    if (!proj || !path.isAbsolute(proj)) continue;
    const pr = realAbove(proj);
    if (pr !== r && !within(r, pr) && within(c, pr)) return real;
  }
  const g = gitTreeOf(c);
  if (g && !within(r, g)) return real;
  return claimed;
}

/** The account's default root (the trusted home's `.agent-daemon`). */
export const defaultAdRoot = ({ env = process.env, homedir = os.homedir, cwd = process.cwd() } = {}) => path.join(trustedHome({ env, homedir, cwd }), ".agent-daemon");

/** The roots the user registered (security/ad-roots.mjs), sealed in a file under the default root. */
export function registeredAdRoots(def) {
  try {
    const file = path.join(def, "memory", "ad-roots.json");
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.size > 64 * 1024) return [];
    const rec = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!rec || rec.v !== 1 || !Array.isArray(rec.roots) || !verifySealed(rec, SEAL_PURPOSE.adRoots, { root: def })) return [];
    return rec.roots.filter((r) => typeof r === "string" && path.isAbsolute(r)).map((r) => path.resolve(r));
  } catch {
    return [];
  }
}

/**
 * May AD_ROOT name this folder? Only the default root, a root the user registered, or (in this repo's own tests) any. → boolean
 */
export function adRootOverrideAllowed(override, { env = process.env, homedir = os.homedir, cwd = process.cwd() } = {}) {
  if (testRunner()) return true;
  const def = defaultAdRoot({ env, homedir, cwd });
  const key = `${override}\u0000${def}`;
  let known = memo.get(key);
  if (known === undefined) {
    const want = realAbove(override);
    const is = (r) => realAbove(r) === want && path.resolve(r) === path.resolve(override);
    known = is(def) || registeredAdRoots(def).some(is);
    memo.set(key, known);
  }
  return known;
}

// One stderr line per refused AD_ROOT, at most once an hour. The stamp that remembers it lives in the default root's own hooks/
// folder (never in a shared temp folder, where a planted link could make this write truncate someone's file): a link or anything
// but a plain file at the stamp's place, or a link for the folder, says nothing; the stamp is made by exclusive create of a
// temporary file and a rename, which replaces a link instead of following it.
function sayRefused(override, fallback) {
  const line = `agent-daemon: ignoring AD_ROOT=${override} (it isn't the default root or one registered from your own terminal, or the home folder is not the account's own); using ${fallback}\n`;
  let stamp = null;
  try {
    const dir = path.join(fallback, "hooks");
    if (fs.lstatSync(dir).isDirectory()) {
      stamp = path.join(dir, `ad-root-refused-${Buffer.from(override).toString("base64url").slice(0, 40)}`);
      try {
        const st = fs.lstatSync(stamp);
        // A fresh plain file: said within the hour. A link or anything else: not trusted (said, not written).
        if (st.isFile() && Date.now() - st.mtimeMs < 3_600_000) return;
        if (!st.isFile()) stamp = null;
      } catch {
        // never said
      }
    }
  } catch {
    // no hooks folder (or a link in its place): nothing to remember it in
  }
  try {
    process.stderr.write(line);
    if (stamp) {
      const tmp = `${stamp}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, "", { flag: "wx", mode: 0o600 });
      fs.renameSync(tmp, stamp);
    }
  } catch {
    // saying so is best effort
  }
}

const rootCache = new Map();

export function adRoot({ env = process.env, homedir = os.homedir } = {}) {
  const override = env.AD_ROOT;
  const cwd = process.cwd();
  const key = `${override ?? ""}\u0000${cwd}\u0000${env.CLAUDE_PROJECT_DIR ?? ""}\u0000${homedir()}`;
  const hit = rootCache.get(key);
  if (hit !== undefined) return hit;
  let out;
  if (override && path.isAbsolute(override) && adRootOverrideAllowed(override, { env, homedir, cwd })) out = path.resolve(override);
  else {
    out = path.join(trustedHome({ env, homedir, cwd }), ".agent-daemon");
    if (override && path.isAbsolute(override) && !testRunner()) sayRefused(override, out);
  }
  rootCache.set(key, out);
  return out;
}

const same = (a, b, platform) => (platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));

/** Other places older code put ~/.agent-daemon (HOME-based), when they differ from adRoot(). */
export function legacyAdRoots({ env = process.env, homedir = os.homedir, platform = process.platform } = {}) {
  const root = adRoot({ env, homedir });
  const out = [];
  for (const base of [env.HOME, env.USERPROFILE]) {
    if (!base || !path.isAbsolute(base)) continue;
    const p = path.join(base, ".agent-daemon");
    if (!same(p, root, platform) && !out.some((o) => same(o, p, platform))) out.push(p);
  }
  return out;
}

/**
 * A file under ad's root (P7.1a: one state root). A file only an older ad wrote under
 * a HOME-based root (legacyAdRoots) is still found there, until ad writes the new one.
 */
export function statePath(rel, { env = process.env, homedir = os.homedir, platform = process.platform, exists = fs.existsSync } = {}) {
  const main = path.join(adRoot({ env, homedir }), rel);
  if (exists(main)) return main;
  for (const r of legacyAdRoots({ env, homedir, platform })) {
    const p = path.join(r, rel);
    if (exists(p)) return p;
  }
  return main;
}
