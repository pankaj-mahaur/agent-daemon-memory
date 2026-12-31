// What the guide at session start (guide.mjs) says about a project, worked out by the memory server a moment after it starts and kept in
// <ad root>/state/packs/guide/<project key>.json. Never on a hook's path: finding the checks walks the project's tree.

import { adRoot } from "../ad-root.mjs";
import { detectProject } from "../verify/detect.mjs";
import { TECHNIQUES } from "../verify/select.mjs";
import { CHECK_KINDS, GUIDE_DIR, GUIDE_FACTS_MAX_BYTES, readGuideFacts } from "./guide.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { packSetting } from "./settings.mjs";
import { writeTextInside } from "./store.mjs";

/** The tree is looked at once a day per project; the notes are counted at every server start. */
export const CHECKS_KEEP_MS = 24 * 60 * 60 * 1000;
const WORD = Object.freeze({ "unit-tests": "tests", lint: "lint", typecheck: "types", build: "build" });

/** Which kinds of checks verify would find here, as words from the fixed list. */
export function checkKinds(dir) {
  // A made-up changed file at the top: a monorepo's own scripts count too, not only its packages'. No git is asked.
  const { stacks, untouched } = detectProject(dir, { changed: ["index.js"] });
  const found = new Set([...stacks, ...untouched].flatMap((s) => TECHNIQUES.filter((t) => WORD[t.id] && t.stack === s.kind && t.applies(s, [])).map((t) => WORD[t.id])));
  return CHECK_KINDS.filter((k) => found.has(k));
}

/** Bring the project's cached facts up to date. `keys`: the memory keys its notes are read by. → true when something was written. */
export async function refreshGuideFacts({ cwd, keys, env = process.env, now = Date.now() }) {
  if (packSetting("guide.inject", { env }) === "off") return false;
  const key = readProjectKey(cwd, { env });
  if (!key) return false;
  const root = adRoot({ env });
  const old = readGuideFacts({ root, key });
  const { projectStats } = await import("../memory/episodic.mjs");
  const notes = (await projectStats({ projectKeys: keys }))?.learnings ?? 0;
  const keep = old && Math.abs(now - old.checkedAt) < CHECKS_KEEP_MS;
  if (keep && old.notes === notes) return false;
  const facts = { v: 1, notes, checks: keep ? old.checks : checkKinds(cwd), checkedAt: keep ? old.checkedAt : now };
  writeTextInside(root, [...GUIDE_DIR], `${key}.json`, `${JSON.stringify(facts)}\n`, { maxBytes: GUIDE_FACTS_MAX_BYTES });
  return true;
}
