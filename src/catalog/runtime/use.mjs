// `catalog use`: a template or a rule as a file of the user's own. Print, or create one that is not
// there: never written over, never tracked, and no instruction file is touched. Who may call the
// write half is gate.mjs's.
import path from "node:path";
import { renderInstall } from "./files.mjs";
import { LIVE_HOSTS } from "./installed.mjs";
import { checkedRecord } from "./install.mjs";
import { PathRefused, below, createBelow, isRel } from "./safe-fs.mjs";
import { lookup } from "./serve.mjs";

export const RULE_MAX = 2500;
const FOLDER = { rule: "docs/rules/", template: "docs/" };

/**
 * What `use` would do; writes nothing. `req`: { ids: [id], out, print, host, allowExperimental }.
 * `print` on the answer is the text to show instead of writing.
 */
export function planUse(ctx, { ids = [], out = null, print = false, host = "claude-code", allowExperimental = false }) {
  const [id] = ids;
  const plan = { id, actions: [], refusals: [] };
  const no = (why) => (plan.refusals.push(why), plan);
  if (!LIVE_HOSTS.includes(host)) return no(`installs go to ${LIVE_HOSTS.join(" or ")}, not ${String(host).slice(0, 40)}`);
  const found = lookup(ctx.index, id);
  if (found.refused) return no(found.refused);
  const { row } = found;
  const record = checkedRecord(ctx.index, row);
  const { kind } = record.meta;
  if (!Object.hasOwn(FOLDER, kind)) return no(`${id} is a ${kind}: use takes a template or a rule (catalog plan ${id})`);
  const [file] = renderInstall({ row, record }, { form: "template", host });
  const body = file.text.replace(/\n+<!-- catalog: [^\n]* -->\n$/, "");
  if (kind === "rule" && body.length > RULE_MAX) return no(`${id} is over ${RULE_MAX} characters, too long for a rule file`);
  const pointer = (at) => `Follow ${at}.`;
  // A rule with no --out is only shown.
  if (print || (out === null && kind === "rule")) {
    plan.print = kind === "rule" ? `${body}\n\n${pointer(`${FOLDER.rule}${id}.md`)}` : body;
    return plan;
  }
  if (row.tier === "experimental" && !allowExperimental) return no(`${id} is experimental: add --allow-experimental to take it`);
  if (!ctx.projectDir) return no("this writes into a project: run it in the project folder");
  const rel = (out ?? `docs/templates/${id}.md`).split(path.sep).join("/").replace(/^\.\//, "");
  if (!isRel(rel) || !rel.startsWith(FOLDER[kind]) || !rel.endsWith(".md")) return no(`--out is a .md file under ${FOLDER[kind]} of the project`);
  try {
    if (below(ctx.projectDir, rel).stat) return no(`${rel} is already there: it is yours, and nothing is written over`);
  } catch (e) {
    if (!(e instanceof PathRefused)) throw e;
    return no(e.message);
  }
  plan.actions.push({ id, rel, text: file.text, pointer: kind === "rule" ? pointer(rel) : null });
  return plan;
}

export const useLines = (ctx, plan, { done = false } = {}) => [
  done ? `catalog use ${plan.id}` : `catalog use ${plan.id} (plan)`,
  ...plan.actions.map((a) => `  ${done ? "wrote" : "write"} ${a.rel} (${a.text.length} characters)`),
  ...plan.actions.filter((a) => a.pointer).map((a) => `  then add this line to CLAUDE.md or AGENTS.md yourself: ${a.pointer}`),
  ...plan.refusals.map((r) => `  refused: ${r}`),
];

/** Plan again and create it. -> the plan, with `done` true when it was written. */
export async function applyUse(ctx, req) {
  const plan = planUse(ctx, req);
  if (plan.refusals.length || !plan.actions.length) return plan;
  for (const a of plan.actions) {
    try {
      createBelow(ctx.projectDir, a.rel, a.text);
    } catch (e) {
      if (e.code !== "EEXIST" && !(e instanceof PathRefused)) throw e;
      plan.refusals.push(`${a.rel} is already there: it is yours, and nothing is written over`);
      return plan;
    }
  }
  return { ...plan, done: true };
}
