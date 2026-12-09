// One creator for the files ad makes once and reads forever (the signing key <root>/memory/wrapup.key, the wrap-up root id, the pack signing
// key <root>/memory/pack-agent.key): shared by wrapup/sign.mjs, security/user-seal.mjs and security/agent-seal.mjs so they agree on how it is made. A plain exclusive-create write lets a concurrent reader see
// an empty file (created, not yet written), and a reader that trims it to "" would sign with an empty key. So the value is written to a
// private temp file first and then linked (or copied exclusively, or renamed) into place, which can't show a half-written file, and what
// is read back is what won.
// Node built-ins only: hooks load it.

import nodeFs from "node:fs";
import path from "node:path";

/**
 * The trimmed content of `file`, made once with `make()` when there is none. Concurrent creators agree: the first link wins and
 * every one reads that value. A file seen empty (a writer in between) is waited for, never taken as a value.
 * heal: a file that is still empty after the wait (a writer that died, an older non-atomic create) is replaced, by a temp file renamed over it:
 * only the user-only paths ask for this (a reader that merely wants the value must not rewrite a key).
 * fsx: the file system (a test's stand-in); defaults to node's.
 */
export function readOrCreate(file, make, { heal = false, fsx = nodeFs } = {}) {
  const read = () => {
    for (let i = 0; i < 50; i++) {
      try {
        const v = fsx.readFileSync(file, "utf8").trim();
        if (v) return v;
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); // 10 ms
    }
    return null;
  };
  const have = read();
  if (have) return have;
  const missing = !fsx.existsSync(file);
  if (!missing && !heal) throw new Error(`${file} is empty`);
  // The folder is private to the user (0700) where it is made here.
  fsx.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${process.getBuiltinModule("node:crypto").randomBytes(4).toString("hex")}.tmp`;
  fsx.writeFileSync(tmp, make(), { flag: "wx", mode: 0o600 });
  try {
    if (!missing) {
      // An empty file stays empty until something replaces it: rename is atomic, and a racing healer's value wins whole.
      fsx.renameSync(tmp, file);
    } else {
      try {
        fsx.linkSync(tmp, file);
      } catch (e) {
        if (e.code !== "EEXIST") {
          // no hard links here (some file systems): an exclusive copy, which fails if the file appeared and can't be seen half-written by a reader that waits
          try {
            fsx.copyFileSync(tmp, file, nodeFs.constants.COPYFILE_EXCL);
          } catch (e2) {
            if (e2.code !== "EEXIST") throw e2;
          }
        }
      }
    }
  } finally {
    fsx.rmSync(tmp, { force: true });
  }
  const v = read();
  if (!v) throw new Error(`${file} could not be created`);
  return v;
}

/** A new signing key: 32 random bytes as hex (the format wrapup/sign.mjs and user-seal.mjs both read). */
export const newKey = () => process.getBuiltinModule("node:crypto").randomBytes(32).toString("hex");
