// The digest's skill-lesson proposal: the writer half of ad's skill proposal format v1,
// copied (not shared) so this package never loads ad's skill code. ad's review reads and
// applies these files; this package only writes them.
//
//   ---
//   ad-proposal: 1
//   kind: skill-lesson
//   skill: <kebab-case name>          (absent when no skill was named)
//   new-sha256: <the fenced content>
//   origin: digest
//   run: <session id>
//   created: <ISO time>
//   ---
//   # Proposed lesson for <name>
//   <why, in prose>
//   ## Lesson
//   <N backticks>markdown            N = the longest backtick run inside + 1, at least 3
//   <the lesson>
//   <N backticks>

import crypto from "node:crypto";

export const KINDS = Object.freeze(["skill-update", "skill-lesson"]);
const KEYS = ["ad-proposal", "kind", "skill", "base-sha256", "new-sha256", "origin", "run", "host", "created"];
// Windows device names can't be folder names.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;

/** A skill name ad will use as a folder name: kebab-case, at most 64 characters. */
export function isSkillName(name) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(name) && !RESERVED.test(name);
}

const normalize = (text) => String(text ?? "").replace(/^\u{FEFF}/u, "").replace(/\r\n/g, "\n");

/** sha256 of a SKILL.md (or any proposal payload), BOM and line endings ignored. */
export function skillSha(text) {
  return crypto.createHash("sha256").update(normalize(text), "utf8").digest("hex");
}

const fenceFor = (body) => "`".repeat(Math.max(3, ...[...String(body).matchAll(/`+/g)].map((m) => m[0].length + 1)));
const oneLine = (v) => String(v).replace(/[\r\n]+/g, " ").trim();

/**
 * @param {{ kind?: "skill-update"|"skill-lesson", skill?: string, base?: string, body: string,
 *           origin: string, run?: string, host?: string, created?: string, why?: string }} p
 */
export function renderSkillProposal({ kind = "skill-update", skill, base, body, origin, run, host, created = new Date().toISOString(), why = "" }) {
  if (!KINDS.includes(kind)) throw new Error(`unknown skill proposal kind: ${kind}`);
  if ((kind === "skill-update" || skill !== undefined) && !isSkillName(skill)) throw new Error(`not a valid skill name: ${JSON.stringify(skill)}`);
  if (kind === "skill-update" && !/^[0-9a-f]{64}$/.test(String(base))) throw new Error("a skill update needs the base SKILL.md's sha256");
  const meta = { "ad-proposal": 1, kind, skill, "base-sha256": kind === "skill-update" ? base : undefined, "new-sha256": skillSha(body), origin, run, host, created };
  const front = KEYS.filter((k) => meta[k] !== undefined && meta[k] !== null && meta[k] !== "").map((k) => `${k}: ${oneLine(meta[k])}`);
  const fence = fenceFor(body);
  const title = kind === "skill-update" ? `# Proposed skill update — ${skill}` : `# Proposed lesson${skill ? ` for ${skill}` : ""}`;
  const section = kind === "skill-update" ? "## Proposed SKILL.md" : "## Lesson";
  // A payload heading inside the prose (an LLM's reflection quoting one) would be taken
  // for the real one: indented, it is no heading.
  const prose = String(why).trimEnd().replace(/^(## (Proposed SKILL\.md|Lesson)[ \t]*)$/gm, " $1");
  return ["---", ...front, "---", title, "", ...(prose ? [prose, ""] : []), section, `${fence}markdown`, `${body}`, fence, ""].join("\n");
}
