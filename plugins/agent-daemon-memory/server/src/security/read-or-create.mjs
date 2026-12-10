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
// A zero-byte file (a dead writer's, or an older non-atomic create) is only replaced when the caller asks (heal), and then under a lock file,
// re-checking that it is still empty once the lock is held, so two healers can't both replace it.
// Node built-ins only: hooks load it.

import nodeFs from "node:fs";
import path from "node:path";

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RETRY = new Set(["EBUSY", "EPERM", "EACCES"]); // Windows: a file just made or being made can be briefly locked to a reader
const WAIT_STEPS = 100; // x 10 ms: how long a file that is there but not yet valid is waited for
const STALE_LOCK_MS = 30_000;

/** A validator for lowercase hex of exactly `n` characters (the format of the keys and the root id). */
export const hexOfLength = (n) => {
  const re = new RegExp(`^[0-9a-f]{${n}}$`);
  return (v) => re.test(v);
};

/**
 * The trimmed content of `file`, made once with `make()` when there is none. Concurrent creators agree: whoever gets the file in place first
 * wins and every one returns that value. A file seen empty or not yet valid (a writer in between) is waited for, never taken as a value.
 * heal: a file that is still empty after the wait (a writer that died, an older non-atomic create) is replaced, whole, under a lock:
 * only the user-only paths ask for this (a reader that merely wants the value must not rewrite a key).
 * valid: does this content have the shape the value should have (default: not empty). A file that is there with content that never becomes
 * valid is returned as it is, for the caller to refuse; it is not replaced.
 * fsx: the file system (a test's stand-in); defaults to node's.
 */
export function readOrCreate(file, make, { heal = false, fsx = nodeFs, valid = (v) => v.length > 0 } = {}) {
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
    const tmp = `${file}.${process.pid}.${process.getBuiltinModule("node:crypto").randomBytes(4).toString("hex")}.tmp`;
    const fd = fsx.openSync(tmp, "wx", 0o600);
    try {
      fsx.writeSync(fd, content);
      fsx.fsyncSync(fd);
    } finally {
      fsx.closeSync(fd);
    }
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
      try {
        fsx.writeSync(fd, content);
        fsx.fsyncSync(fd);
      } catch (e) {
        try {
          fsx.closeSync(fd);
        } catch {}
        fd = undefined;
        fsx.rmSync(file, { force: true }); // ours (made exclusively just now): don't leave a part-written value behind
        throw e;
      } finally {
        if (fd !== undefined) fsx.closeSync(fd);
      }
    } finally {
      fsx.rmSync(tmp, { force: true });
    }
  };

  // The file is there and still zero bytes after the wait. One healer at a time (a lock file made exclusively); under the lock, a file that
  // is no longer empty is left alone.
  const healEmpty = () => {
    const lock = `${file}.heal`;
    let fd;
    try {
      fd = fsx.openSync(lock, "wx", 0o600);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try {
        if (Date.now() - fsx.statSync(lock).mtimeMs > STALE_LOCK_MS) fsx.rmSync(lock, { force: true }); // a healer that died
      } catch {}
      return; // another healer is at it: the caller reads again
    }
    fsx.closeSync(fd);
    let tmp;
    try {
      let size;
      try {
        size = fsx.statSync(file).size;
      } catch (e) {
        if (e.code === "ENOENT") return;
        throw e;
      }
      if (size !== 0) return;
      tmp = writeTmp(make());
      for (let i = 0; ; i++) {
        try {
          fsx.renameSync(tmp, file); // under the lock and still empty: the only writer, so this replaces nothing but the empty file
          tmp = undefined;
          return;
        } catch (e) {
          if (i >= 20 || !RETRY.has(e.code)) throw e;
          sleep(10);
        }
      }
    } finally {
      if (tmp) fsx.rmSync(tmp, { force: true });
      fsx.rmSync(lock, { force: true });
    }
  };

  for (let round = 0; round < 8; round++) {
    const r = read();
    if (r.state === "ok") return r.value;
    if (r.state === "invalid") return r.value; // there, and not what it should be: the caller refuses it; it is not ours to replace
    if (r.state === "absent") {
      create();
    } else {
      if (!heal) throw new Error(`${file} is empty`);
      healEmpty();
    }
  }
  throw new Error(`${file} could not be created`);
}

/** A new signing key: 32 random bytes as hex (the format wrapup/sign.mjs and user-seal.mjs both read). */
export const newKey = () => process.getBuiltinModule("node:crypto").randomBytes(32).toString("hex");
