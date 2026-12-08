// Settings paths that name one file once: with cwd = HOME, the project's
// .claude/settings.json IS the user's settings file (and a link can make two paths one).
import fs from "node:fs";
import path from "node:path";

/** The file's identity: its real path (resolved when it doesn't exist), case-folded where the file system is. */
export function fileKey(file, platform = process.platform) {
  let p;
  try {
    p = fs.realpathSync.native(file);
  } catch {
    p = path.resolve(file);
  }
  return platform === "win32" || platform === "darwin" ? p.toLowerCase() : p;
}

/** The paths with each file kept once (first path wins). `keyOf` picks the path from an item. */
export function uniqueFiles(items, { platform = process.platform, keyOf = (x) => x } = {}) {
  const seen = new Set();
  return items.filter((x) => {
    const k = fileKey(keyOf(x), platform);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
