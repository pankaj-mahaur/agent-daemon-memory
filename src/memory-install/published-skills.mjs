// Uninstall's share of skill folders ad 3.x published into a host's own skills folder
// (P5.7b). The install ledger's host record holds skills: { <name>: { version, sha256, path } };
// each folder carries ad's marker .ad-skill.json { sha256 }. Uninstall drops the host record,
// the only record of those folders, so it removes them here: only a folder of that name
// whose SKILL.md is still what ad wrote. A changed folder is kept, and said so.

import fs from "node:fs";
import path from "node:path";
import { isSkillName, skillSha } from "../digest/skill-lesson.mjs";

export const MARKER = ".ad-skill.json";

/** The folder still holds ad's marker and the SKILL.md the marker names. */
export function ownedUnchanged(dir) {
  try {
    const marker = JSON.parse(fs.readFileSync(path.join(dir, MARKER), "utf8"));
    return Boolean(marker?.sha256) && skillSha(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")) === marker.sha256;
  } catch {
    return false;
  }
}

/**
 * The skill folders ad published for one host record, removed when unchanged.
 * → one result per skill: { name, path, action: "removed" | "kept" | "gone", why?, line? }
 */
export function removePublishedSkills(rec) {
  const results = [];
  for (const [name, s] of Object.entries(rec?.skills ?? {})) {
    if (!isSkillName(name) || !s?.path || path.basename(s.path) !== name) continue;
    if (!fs.existsSync(s.path)) {
      results.push({ name, path: s.path, action: "gone" });
      continue;
    }
    if (ownedUnchanged(s.path)) {
      fs.rmSync(s.path, { recursive: true, force: true, maxRetries: 3 });
      results.push({ name, path: s.path, action: "removed", line: `removed the skill ${name} (${s.path})` });
    } else results.push({ name, path: s.path, action: "kept", why: "it was changed outside ad", line: `kept the skill ${name} (${s.path}): it was changed outside ad` });
  }
  return results;
}
