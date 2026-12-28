// One creator for the files ad makes once and reads forever (the signing key <root>/memory/wrapup.key, the wrap-up root id, the pack signing
// key <root>/memory/pack-agent.key): shared by wrapup/sign.mjs, security/user-seal.mjs and security/agent-seal.mjs so they agree on how it is made.
// Exactly one value wins, and every caller returns the bytes that won:
//   - the value is written to a private temp file (fsynced) and hard-linked into place: link never overwrites, and the file appears whole;
//   - where links are not available (some file systems, or a link refused for any reason but "it exists"), the value is written to the final
//     path with an exclusive open (`wx`), fully written and fsynced. That file can be seen part-written, so a reader waits until the content
//     is valid (`valid`: the expected shape) instead of taking whatever it first sees. Nothing here renames or copies over a file that may be
//     somebody's winner: a rename (or a copy without the exclusive flag) is an overwrite, and two racers doing it end with two keys;
//   - whether the file is absent is decided by the read that failed with ENOENT, never by a second look: "absent" followed by a separate
//     "exists?" is a check-then-act that a racer's link can slip between (that was the Windows seal-key race: the heal step ran on a file a
//     winner had just made, and renamed its own key over it).
// A zero-byte file (a dead writer's, or an older non-atomic create), or one whose content never became valid and has sat untouched for longer
// than STALE_MS (a no-link writer that died part-way), is only replaced when the caller asks (heal), and then under a lock file, re-checking
// once the lock is held, so two healers can't both replace it. A lock older than STALE_MS (a healer that died) is taken by renaming it to a
// unique name, then removed. Removing a temp name is best effort (retried on Windows' EBUSY/EPERM/EACCES, then let go); sweepTemps clears
// what a lock or a crash left behind.
// Node built-ins only: hooks load it.

import nodeFs from "node:fs";
import path from "node:path";

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RETRY = new Set(["EBUSY", "EPERM", "EACCES"]); // Windows: a file just made or being made can be briefly locked to a reader
const WAIT_STEPS = 100; // x 10 ms: how long a file that is there but not yet valid is waited for
const STALE_MS = 30_000; // a lock, a temp name or a never-valid file this old belongs to a process that is gone
const rand = () => process.getBuiltinModule("node:crypto").randomBytes(4).toString("hex");

/** A validator for lowercase hex of exactly `n` characters (the format of the keys and the root id). */
export const hexOfLength = (n) => {
  const re = new RegExp(`^[0-9a-f]{${n}}$`);
  return (v) => re.test(v);
};

/**
 * Is this content the start of a value of `n` hex characters that a writer died before finishing: only hex characters (either case), and fewer than n?
 * (The one kind of never-valid content a heal may replace. A longer file, or one with anything else in it, may be a real secret written another way:
 * uppercase, a trailing note. That is the user's to look at, never replaced.)
 */
export const hexPartialOf = (n) => (v) => /^[0-9a-fA-F]+$/.test(v) && v.length < n;

/** Remove `p` (a file or a folder), retrying where Windows briefly locks it, and let it go if it still won't: never throws. */
export function removeQuiet(p, { fsx = nodeFs } = {}) {
  for (let i = 0; i < 20; i++) {
    try {
      fsx.rmSync(p, { force: true, recursive: true });
      return true;
    } catch (e) {
      if (!RETRY.has(e.code)) return false;
      sleep(10);
    }
  }
  return false;
}

/**
 * Clear the temp names readOrCreate leaves beside `file` (`<file>.<pid>.<hex>.tmp`) when a crash or a lock stopped their removal: ones older
 * than `olderMs`, and ones still hard-linked to the file (a second name for the key, which a reader that wants one name refuses).
 * Never touches the file itself or anything not named like a temp. Never throws; returns how many it removed.
 */
export function sweepTemps(file, { fsx = nodeFs, olderMs = STALE_MS } = {}) {
  let removed = 0;
  try {
    const dir = path.dirname(file);
    const base = path.basename(file);
    const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.\\d+\\.[0-9a-f]{8}\\.tmp$`);
    let keyNlink = 0;
    try {
      keyNlink = fsx.lstatSync(file).nlink;
    } catch {}
    for (const name of fsx.readdirSync(dir)) {
      if (!re.test(name)) continue;
      const t = path.join(dir, name);
      try {
        const st = fsx.lstatSync(t);
        if (!st.isFile()) continue;
        if (Date.now() - st.mtimeMs > olderMs || (st.nlink > 1 && keyNlink > 1)) if (removeQuiet(t, { fsx })) removed++;
      } catch {}
    }
  } catch {}
  return removed;
}

/**
 * The trimmed content of `file`, made once with `make()` when there is none. Concurrent creators agree: whoever gets the file in place first
 * wins and every one returns that value. A file seen empty or not yet valid (a writer in between) is waited for, never taken as a value.
 * heal: a file that is still empty after the wait (a writer that died, an older non-atomic create) is replaced, whole, under a lock:
 * only the user-only paths ask for this (a reader that merely wants the value must not rewrite a key).
 * valid: does this content have the shape the value should have (default: not empty). A file that is there with content that never becomes
 * valid is returned as it is, for the caller to refuse; it is not replaced, unless `partial(content)` says it is the unfinished start of a value
 * (see hexPartialOf) and the file is older than STALE_MS: then a heal caller keeps a copy beside it (`<file>.invalid.<ms>`) and replaces it.
 * fsx: the file system (a test's stand-in); defaults to node's.
 */
export function readOrCreate(file, make, { heal = false, fsx = nodeFs, valid = (v) => v.length > 0, partial = () => false } = {}) {
  // { state: "ok" | "absent" | "empty" | "invalid", value }
  const read = () => {
    let last = null;
    for (let i = 0; i < WAIT_STEPS; i++) {
      try {
        const v = fsx.readFileSync(file, "utf8").trim();
        if (v && valid(v)) return { state: "ok", value: v };
        last = { state: v ? "invalid" : "empty", value: v };
      } catch (e) {
        if (e.code === "ENOENT") return { state: "absent", value: null };
        if (!RETRY.has(e.code)) throw e;
        last = { error: e };
      }
      sleep(10);
    }
    if (last.error) throw last.error;
    return last;
  };

  // The value in a private temp file beside the target (written whole, fsynced).
  const writeTmp = (content) => {
    // The folder is private to the user (0700) where it is made here.
    fsx.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.${rand()}.tmp`;
    const fd = fsx.openSync(tmp, "wx", 0o600);
    try {
      fsx.writeSync(fd, content);
      fsx.fsyncSync(fd);
    } catch (e) {
      try {
        fsx.closeSync(fd);
      } catch {}
      removeQuiet(tmp, { fsx });
      throw e;
    }
    fsx.closeSync(fd);
    return tmp;
  };

  // The file was absent a moment ago: put a value there if still nobody has. Never overwrites.
  const create = () => {
    const content = make();
    const tmp = writeTmp(content);
    try {
      try {
        fsx.linkSync(tmp, file);
        return;
      } catch (e) {
        if (e.code === "EEXIST") return; // somebody else's value is in place
      }
      // No hard link here (a file system without them, or a refusal): an exclusive open on the final path, written whole and fsynced.
      // Readers wait for a valid value, so a reader that catches this file part-written does not take the part.
      let fd;
      try {
        fd = fsx.openSync(file, "wx", 0o600);
      } catch (e) {
        if (e.code === "EEXIST") return;
        throw e;
      }
      const mine = fsx.fstatSync(fd, { bigint: true }); // bigint: a Windows file id is more than a number holds, and neighbours would compare equal
      try {
        fsx.writeSync(fd, content);
        fsx.fsyncSync(fd);
      } catch (e) {
        try {
          fsx.closeSync(fd);
        } catch {}
        fd = undefined;
        // Don't leave a part-written value behind, but only if the file at that path is still the one we made (not a rival's by now).
        try {
          const now = fsx.lstatSync(file, { bigint: true });
          if (now.ino === mine.ino && now.dev === mine.dev) removeQuiet(file, { fsx });
        } catch {}
        throw e;
      } finally {
        if (fd !== undefined) fsx.closeSync(fd);
      }
    } finally {
      removeQuiet(tmp, { fsx }); // best effort: the value is in place whatever this does
    }
  };

  // The file is there and, after the wait, is zero bytes or (stale) never became valid. One healer at a time (a lock file made exclusively);
  // under the lock the file is looked at again and left alone if it is now fine.
  const healFile = (state) => {
    const lock = `${file}.heal`;
    let fd;
    try {
      fd = fsx.openSync(lock, "wx", 0o600);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      // A lock this old is a healer that died. Take it by renaming it to a name of its own (one taker wins), look at what we took, and if it
      // was not old after all (a fresh lock slipped in between) put it back; then clear it.
      try {
        if (Date.now() - fsx.lstatSync(lock).mtimeMs > STALE_MS) {
          const gone = `${lock}.stale.${process.pid}.${rand()}`;
          fsx.renameSync(lock, gone);
          if (Date.now() - fsx.lstatSync(gone).mtimeMs > STALE_MS) removeQuiet(gone, { fsx });
          else {
            try {
              fsx.linkSync(gone, lock);
              removeQuiet(gone, { fsx });
            } catch {}
          }
        }
      } catch {}
      return; // another healer is at it: the caller reads again
    }
    fsx.closeSync(fd);
    let tmp;
    try {
      let st;
      try {
        st = fsx.lstatSync(file);
      } catch (e) {
        if (e.code === "ENOENT") return;
        throw e;
      }
      if (st.size !== 0) {
        if (state !== "invalid" || Date.now() - st.mtimeMs <= STALE_MS) return;
        let v = "";
        try {
          v = fsx.readFileSync(file, "utf8").trim();
        } catch {}
        if (v && (valid(v) || !partial(v))) return; // it became a value while we took the lock, or is not an unfinished write
        // Keep what was there before it is replaced (never lose bytes): if the copy can't be made, the file stays.
        let kept = false;
        for (let i = 0; i < 5 && !kept; i++) {
          try {
            fsx.copyFileSync(file, `${file}.invalid.${Date.now() + i}`, nodeFs.constants.COPYFILE_EXCL);
            kept = true;
          } catch (e) {
            if (e.code !== "EEXIST") return;
          }
        }
        if (!kept) return;
      }
      tmp = writeTmp(make());
      for (let i = 0; ; i++) {
        try {
          fsx.renameSync(tmp, file); // under the lock and the file is still the dead writer's: the only replacer
          tmp = undefined;
          return;
        } catch (e) {
          if (i >= 20 || !RETRY.has(e.code)) throw e;
          sleep(10);
        }
      }
    } finally {
      if (tmp) removeQuiet(tmp, { fsx });
      removeQuiet(lock, { fsx });
    }
  };

  for (let round = 0; round < 8; round++) {
    const r = read();
    if (r.state === "ok") return r.value;
    if (r.state === "absent") {
      create();
    } else if (r.state === "invalid") {
      // There, and not what it should be. A fresh one is a writer in between or somebody's file: the caller refuses it. One that has sat
      // that way past STALE_MS is a dead no-link writer's, and a heal caller replaces it.
      let old = false;
      try {
        old = heal && partial(r.value) && Date.now() - fsx.lstatSync(file).mtimeMs > STALE_MS;
      } catch {}
      if (!old) return r.value;
      healFile("invalid");
    } else {
      if (!heal) throw new Error(`${file} is empty`);
      healFile("empty");
    }
  }
  throw new Error(`${file} could not be created`);
}

/** A new signing key: 32 random bytes as hex (the format wrapup/sign.mjs and user-seal.mjs both read). */
export const newKey = () => process.getBuiltinModule("node:crypto").randomBytes(32).toString("hex");
