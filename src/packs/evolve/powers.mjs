// The powers a skill that came from evidence may not have (packs-2 plan 5.11, E1L): `allowed-tools`, hooks, scripts, a shell command run
// inline (`!`), and the other keys that change what a skill may do (context, agent, shell), in any YAML spelling. The wrap-up screen FLAGS these
// (a flagged proposal can never be applied); the evolve checks REFUSE them at submit, for every skill proposal, so nothing carrying a power
// is even stored. Two judgements: on the pieces a proposal brings (a new skill's whole text; an edit's new text), and, for a change to an
// existing skill, on the FILE it would leave (powers, inline shell, script mentions and unreadable front matter the file did not have).
// The front matter is read twice: by the strict reader (wrapup/frontmatter.mjs) and as text with the YAML spellings of a key folded away.
// Pure: no I/O.

import { foldedPowers, frontMatterBlock, parseFrontMatter, powerChanges } from "../../wrapup/frontmatter.mjs";

const LINE_POWERS = [
  { name: "allowed-tools", re: /^[ \t]*["']?allowed[-_]tools["']?[ \t]*:/im },
  { name: "hooks", re: /^[ \t]*["']?hooks["']?[ \t]*:/im },
  { name: "context", re: /^[ \t]*["']?context["']?[ \t]*:/im },
  { name: "agent", re: /^[ \t]*["']?agent["']?[ \t]*:/im },
  { name: "shell", re: /^[ \t]*["']?shell["']?[ \t]*:/im },
  { name: "scripts", re: /^[ \t]*["']?scripts["']?[ \t]*:/im },
];
const INLINE_SHELL = /!\s?`{1,2}[\s\S]+?`{1,2}|`{3,}[ \t]*!/g;
const SCRIPT_FILE = /(?:^|[\s("'`/])(?:\.\/)?scripts\/[\w.-]+/gm;
const count = (re, t) => (String(t ?? "").match(re) ?? []).length;

/** The text a proposal would add to a skill file: the whole body of a new skill, else the new text of its edits and the appended text. */
export const addedText = (p) => (typeof p?.body === "string" && p.body ? p.body : [...(Array.isArray(p?.edits) ? p.edits.map((e) => e?.new) : []), p?.append].filter((t) => typeof t === "string").join("\n"));

/** The powers named by a text's front matter (both readings): the strict reader's and the folded text scan's. */
const frontMatterPowers = (text) => new Set([...parseFrontMatter(text).powers, ...foldedPowers(frontMatterBlock(text))]);

/** The powers named, sorted (the keys above, plus "inline shell" and "script file"). [] when none. */
export function powersIn(p) {
  const text = addedText(p);
  const found = new Set();
  if (typeof p?.body === "string" && p.body) for (const k of frontMatterPowers(p.body)) found.add(k);
  for (const { name, re } of LINE_POWERS) if (re.test(text)) found.add(name);
  if (count(INLINE_SHELL, text)) found.add("inline shell");
  // A skill that ships or points at a script folder carries code the review does not see.
  if (count(SCRIPT_FILE, text)) found.add("script file");
  return [...found].sort();
}

/** → null when the proposal's pieces add no power (and a new skill's front matter reads cleanly), else the refusal text. */
export function powerProblem(p) {
  const found = powersIn(p);
  if (found.length) return `a skill made from evidence gets no powers (${found.join(", ")}): no allowed-tools, hooks, scripts or inline shell`;
  if (typeof p?.body === "string" && p.body) {
    const fm = parseFrontMatter(p.body);
    if (fm.problems.length) return `a skill made from evidence has plain front matter: ${fm.problems[0]}`;
  }
  return null;
}

/**
 * A change to an existing skill, judged on the file it leaves. → null when the result carries no power, inline command or script mention the
 * file did not already carry in the same form, and no front-matter form the strict reader refuses that the file did not already have; else the
 * refusal text. A power the file had with another value (allowed-tools widened, a changed hook command, a swapped inline command) is a change.
 */
export function resultProblem(baseText, resultText) {
  const changes = powerChanges(baseText, resultText);
  const added = changes.map((c) => c.name);
  if (count(SCRIPT_FILE, resultText) > count(SCRIPT_FILE, baseText)) added.push("script file");
  if (added.length) return `a skill made from evidence gets no powers (${[...new Set(added)].sort().join(", ")}): the change would leave the file with them`;
  const a = parseFrontMatter(baseText);
  const b = parseFrontMatter(resultText);
  const fresh = b.problems.find((m) => !a.problems.includes(m));
  if (fresh) return `the change would leave the front matter in a form this check cannot read (${fresh})`;
  return null;
}
