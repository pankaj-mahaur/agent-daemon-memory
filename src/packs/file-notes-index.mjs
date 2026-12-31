// The list of files a project's notes mention (file-notes.mjs reads it on every edit and shell command), brought up to date by the memory
// server a moment after it starts. Names only. It may hold too many (a forgotten note's file): the text always comes from the store.

import { adRoot } from "../ad-root.mjs";
import { filesNamed } from "./file-names.mjs";
import { FILES_DIR, FILES_MAX_BYTES, readFileNames } from "./file-notes.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { packSetting } from "./settings.mjs";
import { writeTextInside } from "./store.mjs";
import { foldsCase, projectTops } from "./touched-files.mjs";

export const FILES_MAX = 1500;

/** `keys`: the memory keys the project's notes are read by. → true when something was written. */
export async function refreshFileNames({ cwd, keys, env = process.env }) {
  if (packSetting("guide.files", { env }) === "off") return false;
  const key = readProjectKey(cwd, { env });
  if (!key || !Array.isArray(keys) || !keys.length) return false;
  const { db, learningVisibility } = await import("../memory/episodic.mjs");
  const handle = await db();
  if (!handle) return false;
  const vis = learningVisibility("l", keys, "project");
  const names = new Set();
  const reads = { tops: projectTops(cwd), ignoreCase: foldsCase() };
  // Newest first, so a very large store loses its oldest names.
  for (const row of handle.all(`SELECT l.text FROM learnings l WHERE ${vis.sql} ORDER BY l.id DESC LIMIT 20000`, vis.params)) {
    for (const n of filesNamed(row.text, { max: 20, ...reads })) names.add(n);
    if (names.size >= FILES_MAX) break;
  }
  // Within the file's size: about 60 bytes are the wrapping.
  let room = FILES_MAX_BYTES - 60;
  const files = [...names].slice(0, FILES_MAX).filter((n) => (room -= Buffer.byteLength(JSON.stringify(n)) + 1) > 0).sort();
  const root = adRoot({ env });
  if (JSON.stringify(readFileNames({ root, key })) === JSON.stringify(files)) return false;
  writeTextInside(root, [...FILES_DIR], `${key}.json`, `${JSON.stringify({ v: 1, files })}\n`, { maxBytes: FILES_MAX_BYTES });
  return true;
}
