// The powers a skill that came from evidence may not have (packs-2 plan 5.11, E1L): `allowed-tools`, hooks, scripts, a shell command run
// inline (`!`), and the other keys that change what a skill may do (context, agent, shell). The wrap-up screen FLAGS these for every
// skill; an evolve-origin skill is REFUSED. The check reads the text twice (the front matter as a strict parser sees it, and every line as
// text), so a form one reads differently from the other still names the power. Pure: no I/O.

import { parseFrontMatter } from "../../wrapup/frontmatter.mjs";

const LINE_POWERS = [
  { name: "allowed-tools", re: /^[ \t]*["']?allowed[-_]tools["']?[ \t]*:/im },
  { name: "hooks", re: /^[ \t]*["']?hooks["']?[ \t]*:/im },
  { name: "context", re: /^[ \t]*["']?context["']?[ \t]*:/im },
  { name: "agent", re: /^[ \t]*["']?agent["']?[ \t]*:/im },
  { name: "shell", re: /^[ \t]*["']?shell["']?[ \t]*:/im },
  { name: "scripts", re: /^[ \t]*["']?scripts["']?[ \t]*:/im },
];

/** The text a proposal would add to a skill file: the whole body of a new skill, else the new text of its edits and the appended text. */
export const addedText = (p) => (typeof p?.body === "string" && p.body ? p.body : [...(Array.isArray(p?.edits) ? p.edits.map((e) => e?.new) : []), p?.append].filter((t) => typeof t === "string").join("\n"));

/** The powers named, sorted (the keys above, plus "inline shell" and "script file"). [] when none. */
export function powersIn(p) {
  const text = addedText(p);
  const found = new Set();
  if (typeof p?.body === "string" && p.body) for (const k of parseFrontMatter(p.body)?.powers ?? []) found.add(k);
  for (const { name, re } of LINE_POWERS) if (re.test(text)) found.add(name);
  if (/!`[^`\n]+`|```!/.test(text)) found.add("inline shell");
  // A skill that ships or points at a script folder carries code the review does not see.
  if (/(?:^|[\s("'`])(?:\.\/)?scripts\/[\w.-]+/m.test(text)) found.add("script file");
  return [...found].sort();
}

/** → null when the proposal adds no power, else the refusal text. */
export function powerProblem(p) {
  const found = powersIn(p);
  return found.length ? `a skill made from evidence gets no powers (${found.join(", ")}): no allowed-tools, hooks, scripts or inline shell` : null;
}
