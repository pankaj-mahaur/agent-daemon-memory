// An adapted copy of an item: a skill folder that names what it was made from and keeps its own
// version. Its text is the shipped one, or the user's draft, which passes the wrap-up's screen and
// the powers check before it is written. Pure.
import { findSecrets } from "../../security/secret-patterns.mjs";
import { powersIn, powerProblem } from "../../packs/evolve/powers.mjs";
import { injectionFlags } from "../../memory/injection-flags.mjs";
import { hasHidden, hasLoneCR } from "../../wrapup/screen.mjs";
import { frontOf, renderInstall } from "./files.mjs";
import { commandForm, frontMatterExtras } from "./hosts.mjs";
import { bodyOf, normalise } from "./item.mjs";
import { resolveTokens } from "./links.mjs";

export const DRAFT_MAX = 12000;

/** Why a draft can't become a skill; [] when it can. */
export function draftProblems(text) {
  const out = [];
  if (!bodyOf(text).trim()) return ["the draft is empty"];
  if (text.length > DRAFT_MAX) out.push(`the draft is over ${DRAFT_MAX} characters`);
  const powers = powersIn({ body: normalise(text) });
  if (powers.length) out.push(`an adapted copy gets no powers (${powers.join(", ")}): take them out of the draft`);
  else {
    const unreadable = powerProblem({ body: normalise(text) });
    if (unreadable) out.push(`the draft's front matter can't be read: write plain \`key: value\` lines`);
  }
  if (findSecrets(text).length) out.push("the draft holds what looks like a secret");
  if (hasHidden(text)) out.push("the draft holds invisible or control characters");
  if (hasLoneCR(normalise(text))) out.push("the draft holds a bare carriage return");
  for (const flag of injectionFlags(text)) out.push(`the draft reads as unsafe: ${flag}`);
  return out;
}

/** -> [{ path, text }] below the skills folder. `draft` replaces the shipped text and its references. */
export function renderAddon({ row, record }, { host, as, draft = null, refForItem }) {
  const { meta } = record;
  const shipped = renderInstall({ row, record }, { form: "skill", host, as, refForItem });
  const given = draft === null ? {} : frontOf(draft);
  // Only a one-line value is taken: a block scalar reads here as its marker.
  const line = (value) => (value === undefined || /^[>|]/.test(String(value)) ? undefined : String(value));
  const hint = line(draft === null ? frontOf(record.body)["argument-hint"] : given["argument-hint"]);
  const head = [
    "---",
    `name: ${as}`,
    `description: ${JSON.stringify(line(given.description) ?? String(meta.description ?? meta.summary))}`,
    ...(hint ? [`argument-hint: ${JSON.stringify(hint)}`] : []),
    ...(draft === null ? [`license: ${meta.provenance.license}`] : []),
    "version: 1",
    "metadata:",
    `  catalog-derives: ${JSON.stringify(`${row.id}@${row.version}`)}`,
    ...frontMatterExtras(host, { delivery: "typed" }),
    "---",
    "",
    "",
  ].join("\n");
  const body = draft === null ? resolveTokens(bodyOf(record.body), { item: refForItem, shipped: (name) => commandForm(host, name) }) : bodyOf(draft);
  const skill = `${as}/SKILL.md`;
  const rest = shipped.filter((f) => f.path !== skill && (draft === null || !f.path.startsWith(`${as}/references/`)));
  return [{ path: skill, text: `${head}${body.replace(/\s+$/, "")}\n` }, ...rest];
}
