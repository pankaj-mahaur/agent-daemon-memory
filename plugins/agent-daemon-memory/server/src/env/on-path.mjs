// One PATH lookup for every caller (doctor's command.missing, the hook-liveness checks):
// a hook entry counts as running only when its program resolves the way doctor says.
import fs from "node:fs";
import path from "node:path";

const fileAt = (f) => {
  try {
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};

/** Look a bare command name up on PATH (PATHEXT on Windows). */
export function onPath(name, { env = process.env, platform = process.platform, isFile = fileAt } = {}) {
  const win = platform === "win32";
  const pm = win ? path.win32 : path.posix;
  const exts = win ? ["", ...String(env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";")] : [""];
  for (const dir of String(env.PATH ?? env.Path ?? "").split(win ? ";" : ":").filter(Boolean)) {
    for (const x of exts) if (isFile(pm.join(dir, name + x))) return true;
  }
  return false;
}
