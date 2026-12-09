// One creator for the files ad makes once and reads forever: the pack signing key <root>/memory/pack-agent.key (security/agent-seal.mjs) today,
// and the user's key <root>/memory/wrapup.key and the wrap-up root id once wrapup/sign.mjs and security/user-seal.mjs adopt it (PR 72;
// on main they still make those with their own exclusive create). A plain exclusive-create write lets a concurrent reader see
// an empty file (created, not yet written), and a reader that trims it to "" would sign with an empty key. So the value is written to a
// private temp file first and then linked (or renamed) into place, which can't show a half-written file, and what is read back is what won.
// Node built-ins only: hooks load it.

import fs from "node:fs";
import path from "node:path";

/**
 * The trimmed content of `file`, made once with `make()` when there is none. Concurrent creators agree: the first link wins and
 * every one reads that value. A file seen empty (a writer in between) is waited for, never taken as a value.
 */
export function readOrCreate(file, make) {
  const read = () => {
    for (let i = 0; i < 50; i++) {
      try {
        const v = fs.readFileSync(file, "utf8").trim();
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${process.getBuiltinModule("node:crypto").randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, make(), { flag: "wx", mode: 0o600 });
  try {
    fs.linkSync(tmp, file);
  } catch (e) {
    if (e.code !== "EEXIST") {
      // no hard links here (some file systems): rename, which can't leave a half-written file either
      if (!fs.existsSync(file)) fs.renameSync(tmp, file);
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const v = read();
  if (!v) throw new Error(`${file} could not be created`);
  return v;
}

/** A new signing key: 32 random bytes as hex (the format wrapup/sign.mjs and user-seal.mjs both read). */
export const newKey = () => process.getBuiltinModule("node:crypto").randomBytes(32).toString("hex");
