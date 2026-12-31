// The project's checks, named once code has changed in a second file: one line beside that edit, once per session (and once per subagent).
// The plugin's `tool.before` row for Claude Code (hooks/step-table.mjs); the setting `guide.moments`.
//
// One changed file is often a small edit that needs no plan, so the first one passes in silence. Text only, never a decision. The kinds of
// checks come from the guide's cached facts (guide.mjs), words from a fixed list; a project without checks gets nothing. What was counted is
// kept as markers (memory/recall-deliver.mjs): no file or command is written down, and of two edits at the same moment one says the line.

import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { readGuideFacts } from "./guide.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { packSetting } from "./settings.mjs";

const DAY = 24 * 60 * 60 * 1000;
const EDITS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const CODE = /\.(?:[cm]?[jt]sx?|py|ipynb|go|rs|java|kts?|rb|php|cs|c|cc|cpp|h|hpp|swift|scala|vue|svelte|sql|sh)$/i;
const IN_PLACE = /\b(?:sed|perl)\b[^|;&\n]{0,400}?\s-(?:p?i|[a-zA-Z]{0,4}i)(?=[\s.'"])[^|;&\n]{0,2000}/g;
const MANY = /[*{]/;

/** The code files this call changes, as full paths; a pattern stands for more than one. */
export function changedCode(input, { dir }) {
  const at = (p) => path.resolve(dir, p);
  if (EDITS.has(input?.tool_name)) {
    const p = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    return typeof p === "string" && CODE.test(p) ? [at(p)] : [];
  }
  const command = input?.tool_name === "Bash" ? input.tool_input?.command : null;
  if (typeof command !== "string" || command.length > 20_000) return [];
  const files = new Set();
  for (const [part] of command.matchAll(IN_PLACE)) {
    for (const word of part.split(/\s+/).slice(2)) {
      const p = word.replace(/^['"]|['"]$/g, "");
      if (!CODE.test(p) || /[$`()\\|]/.test(p)) continue;
      files.add(at(p));
      if (MANY.test(p)) files.add(`${at(p)} (more)`);
    }
  }
  return [...files].slice(0, 20);
}

export const checksText = (checks) =>
  `Code has now changed in more than one file. This project has checks for that (${checks.join(", ")}): \`verify_plan\` names the exact commands for the current diff, once the edits are in.`;

/** The line for this call, or null. */
export async function checksMoment(input, { dir, env = process.env, now = Date.now() } = {}) {
  const session = typeof input?.session_id === "string" && input.session_id ? input.session_id : null;
  if (!dir || !session) return null;
  const files = changedCode(input, { dir });
  if (!files.length || packSetting("guide.moments", { env }) === "off") return null;
  const root = adRoot({ env });
  const { claimDelivery, deliveredAt } = await import("../memory/recall-deliver.mjs");
  const agent = typeof input.agent_id === "string" ? input.agent_id : "";
  const mark = (event, what = "") => ({ session, event, what: `${agent}\0${what}` });
  if (deliveredAt(mark("checks.moment"), { root }) !== null) return null;
  const claim = (m) => claimDelivery(m, { root, now, windowMs: DAY });
  // Each file counts once; the first of them claims "one file changed", every further one finds that claimed.
  const second = files.filter((f) => claim(mark("checks.file", f))).filter(() => !claim(mark("checks.first"))).length > 0;
  if (!second) return null;
  const checks = readGuideFacts({ root, key: readProjectKey(dir, { env }) })?.checks ?? [];
  if (!checks.length || !claim(mark("checks.moment"))) return null;
  return checksText(checks);
}

/** The row: adds the line to what the call's earlier rows said. A denied call gets nothing. */
export async function checksMomentStep(ctx) {
  const { call, log, projectDir } = ctx;
  if (!call.input || call.out?.hookSpecificOutput?.permissionDecision) return;
  try {
    const text = await checksMoment(call.input, { dir: projectDir(call.input, call.host) });
    if (!text) return;
    const said = call.out?.hookSpecificOutput?.additionalContext;
    call.out = { ...(call.out ?? {}), hookSpecificOutput: { hookEventName: "PreToolUse", ...(call.out?.hookSpecificOutput ?? {}), additionalContext: said ? `${said}\n\n${text}` : text } };
  } catch (err) {
    await log(`the project's checks could not be named: ${err?.message ?? err}`);
  }
}
