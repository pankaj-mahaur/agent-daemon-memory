// An accepted learning's words as a rule's pattern, for `rules add` (MCP launch plan L7, design D4). Pure.
// (`review` offers no rules: a rule is made only by the user's own `rules add`.)
//
//   proposalFor(text)       an accepted learning's words → {kind, pattern} through L4c's
//                           deriveRule plus branchesOf (D6), or null (not a rule)
//   patternText / parsePatternText
//                           the one-line grammar of `rules add --pattern`:
//                           `<program> [<sub>|…] [<flag>|…] [on <branch>,…]` or `write <glob> …`
//   ruleSummary(kind, pattern, decision)
//                           "notes `npm install|ci`" — the words `rules list` and the
//                           removal confirmation use

import { deriveRule } from "../rules/derive.mjs";
import { branchesOf } from "../rules/branches.mjs";
import { validPattern } from "./rules-service.mjs";


/** → {kind, pattern} or null. */
export function proposalFor(text) {
  const r = deriveRule(String(text ?? ""));
  if (r.type !== "command" && r.type !== "write") return null;
  const pattern = { ...r };
  if (r.type === "command") {
    const b = branchesOf(text, r);
    if (b) pattern.branches = b;
  }
  try {
    return { kind: r.type, pattern: validPattern(r.type, pattern) };
  } catch {
    return null; // names ad, or not a pattern a rule can hold
  }
}

/** The one-line text of a pattern (`rules list`). */
export function patternText(kind, p) {
  if (kind === "write" || p?.type === "write") return `write ${(p?.globs ?? []).join(" ")}`;
  if (p?.type === "policy") return `starter safety policy: ${p.family}`;
  const words = [p?.program, (p?.subcommands ?? []).join("|"), (p?.flags ?? []).join("|")].filter(Boolean);
  return words.join(" ") + (p?.branches?.length ? ` on ${p.branches.join(",")}` : "");
}

/**
 * Parse a typed pattern (validated by validPattern). → {kind, pattern}
 * or {error}. Flags are the words that start with "-"; the rest after the program are
 * subcommands; `on a,b` at the end names branches.
 */
export function parsePatternText(text) {
  const s = String(text ?? "").trim();
  if (!s || s.length > 400) return { error: "type a pattern on one line" };
  const words = s.split(/\s+/);
  try {
    if (words[0].toLowerCase() === "write") {
      const globs = words.slice(1);
      if (!globs.length) return { error: "write needs at least one file pattern" };
      return { kind: "write", pattern: validPattern("write", { type: "write", globs }) };
    }
    let branches = null;
    const on = words.findIndex((w, i) => i > 0 && w.toLowerCase() === "on");
    let body = words;
    if (on > 0) {
      branches = words.slice(on + 1).join(",").split(",").map((b) => b.trim()).filter(Boolean);
      if (!branches.length) return { error: "name the branches after on" };
      body = words.slice(0, on);
    }
    const [program, ...rest] = body;
    const alts = rest.flatMap((w) => w.split("|")).filter(Boolean);
    const flags = alts.filter((w) => w.startsWith("-"));
    const subs = alts.filter((w) => !w.startsWith("-"));
    const pattern = { type: "command", program, subcommands: subs.length ? subs : null, flags: flags.length ? flags : null };
    if (branches) pattern.branches = branches;
    const clean = validPattern("command", pattern);
    if (branches && !clean.branches) return { error: "branch names are letters, digits and . / - _" };
    return { kind: "command", pattern: clean };
  } catch (e) {
    return { error: String(e?.message ?? e).replace(/^rules: /, "") };
  }
}

/** "notes `npm install|ci`" / "stops writes to `migrations/**`". */
export function ruleSummary(kind, pattern, decision = "ask") {
  const verb = decision === "deny" ? "stops" : "notes";
  if (kind === "write" || pattern?.type === "write") return `${verb} writes to \`${(pattern?.globs ?? []).join(" ")}\``;
  return `${verb} \`${patternText(kind, pattern)}\``;
}
