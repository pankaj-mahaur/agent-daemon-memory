// Does this Claude Code honour the plugin's SKILL.md Read hook filter, `"if": "Read(**/SKILL.md)"`? (packs-2 spike S2; shown by `packs status`.)
//
// From Claude Code's own changelog: hook `if` conditions were added in 2.1.85 ("Added conditional `if` field for hooks ... to filter when they
// run, reducing process spawning overhead"), and `if` conditions for Read, Edit and Write paths were fixed in 2.1.176 ("documented patterns like
// `Read(~/.ssh/**)` ... now match correctly"). So:
//   before 2.1.85   the field is ignored: the plugin's Read hook starts a process on EVERY Read (about 60 ms each), and logs only SKILL.md ones
//   2.1.85 to 2.1.175   the filter exists but a Read path pattern may not match: skill reads may go unlogged
//   2.1.176 and later   the filter works: a Read of any other file costs no process
// (The exact fix behind each line was read from the changelog, not tested on those versions.) No version found: said so, nothing assumed.

export const IF_SINCE = "2.1.85";
export const READ_PATHS_FIXED = "2.1.176";

const parts = (v) => String(v ?? "").match(/^(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number) ?? null;
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** @returns {{ state: "ok"|"unreliable"|"unsupported"|"unknown", version: string|null, note: string }} */
export function readFilterVerdict(version) {
  const v = parts(version);
  if (!v) return { state: "unknown", version: null, note: "Claude Code's version was not found, so whether it honours the SKILL.md read filter is unknown (it does from 2.1.176; before 2.1.85 the filter is ignored and the plugin's Read hook would start a process on every Read)" };
  if (cmp(v, parts(IF_SINCE)) < 0) return { state: "unsupported", version, note: `Claude Code ${version} predates the hook \`if\` filter (added in ${IF_SINCE}): the plugin's Read hook starts a process on EVERY Read (about 60 ms each). Update Claude Code (turning the log off does not stop the process start)` };
  if (cmp(v, parts(READ_PATHS_FIXED)) < 0) return { state: "unreliable", version, note: `Claude Code ${version} has the \`if\` filter, but its Read path patterns were only fixed in ${READ_PATHS_FIXED}: SKILL.md reads may not be logged (the Skill tool and typed /skill are)` };
  return { state: "ok", version, note: `Claude Code ${version} honours the SKILL.md read filter: a Read of any other file starts no process` };
}
