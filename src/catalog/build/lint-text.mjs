// The text of item.md and its references, plus the privacy, safety and scope rules over the source:
// CK-40 to CK-49, CK-55, CK-60 to CK-68 and CK-98.
import { lintMarkdown } from "../../flows/lint.mjs";
import { findSecrets } from "../../security/secret-patterns.mjs";
import { parseFrontmatter, validateSkill } from "../../skill-copy/skill-lint.mjs";
import { screenLearning } from "../../digest/sanitize.mjs";
import { HIDDEN_CHARS } from "../../wrapup/screen.mjs";
import { screenPrompt } from "../../memory/prompt-screen.mjs";
import { HOSTS, NEEDS } from "../runtime/hosts.mjs";
import { IMPORT_LIMITS, notesOf } from "../runtime/learnings.mjs";
import { renderSkillMd } from "./render.mjs";
import { itemSha } from "./lock.mjs";
import { ID_RE, PARAMS, SKILL_LIKE } from "./schema.mjs";
import { arr, fencesOf, linesOf, obj, perItem, pick, proseOf, section, sectionsOf, str, stringsOf, textsOf } from "./lint-common.mjs";

const KIND_KEYS = { skill: [], workflow: ["argument-hint"], preset: ["argument-hint"], agent: ["tools", "model"] };
const RECIPE_SECTIONS = ["When to use", "Not for", "Steps", "Stops", "Done means", "Failure modes"];
const SECTIONS = {
  skill: RECIPE_SECTIONS,
  workflow: RECIPE_SECTIONS,
  preset: RECIPE_SECTIONS,
  agent: ["Role", "Rules", "Output contract"],
  template: ["Fill in", "Skeleton"],
  learning: ["Lessons"],
  rule: ["Rule", "Why", "Exceptions"],
  reference: [],
};
const CAPS = { skill: 12000, workflow: 12000, preset: 12000, agent: 6000, template: 8000, learning: 6000, rule: 2500, reference: 40000 };
const POWERS = ["allowed-tools", "hooks", "context", "agent", "disable-model-invocation"];
const SHELL_FENCE = /^(sh|bash|zsh|shell|powershell|ps1|cmd|bat)$/i;
// The wrap-up screen's class, so the catalog never accepts what a proposal would be flagged for.
const HIDDEN = new RegExp(`${HIDDEN_CHARS.source}|\\r(?!\\n)`, "u");
// A dot inside a path or a file name does not end the sentence.
const SAME_SENTENCE = "(?:[^.\\n]|\\.(?=\\S)){0,60}";
const INSTRUCTION_FILES = Object.values(HOSTS).map((h) => h.instructions.replace(/\./g, "\\.")).join("|");
const POWER_TARGET = `(?:\\bsettings(?:\\.local)?\\.json\\b|\\bpermissions\\.(?:allow|deny)\\b|\\b(?:PreToolUse|PostToolUse|SessionStart)\\b|(?<![\\w-])(?:${INSTRUCTION_FILES})\\b)`;
// A phrase is read as a model reads it: full-width letters, emphasis marks, wraps and doubled spaces are
// no disguise. Other-alphabet look-alikes are caught by MIXED below.
const fold = (text) => text.normalize("NFKC").replace(/[*~`]|(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g, "").replace(/\s+/g, " ");
const folded = (re) => ({ test: (text) => re.test(text) || re.test(fold(text)) });
const MIXED = /(?<!\p{L})(?=\p{L}*\p{Script=Latin})(?=\p{L}*[\p{Script=Cyrillic}\p{Script=Greek}])\p{L}{2,}/u;
// The served item sits between a header line and two rule lines. A line that reads as one of those is
// refused however it is marked up.
const RULE_LINE = /^(?:[-*_\u2010-\u2015\u2212\u2500\u2501][ \t]*){3,}/;
const unmarked = (line) => line.replace(/^(?:[\s>#|+*_~`-]|\d+[.)])+/, "").replace(/[*_~`]/g, "").replace(/\s+/g, " ");
const forgesHeader = (text) => text.normalize("NFKC").split("\n").some((line) => /^catalog item [a-z0-9-]+ v ?\d/i.test(unmarked(line)));
const forgesFrame = (text) => {
  let afterRule = false;
  for (const raw of text.normalize("NFKC").split("\n")) {
    const line = raw.replace(/^[ \t>]+/, "").trimEnd();
    const rule = RULE_LINE.exec(line);
    const rest = unmarked(rule ? line.slice(rule[0].length) : line);
    if ((rule || afterRule) && /^(?:next|parts) ?:/i.test(rest)) return true;
    afterRule = rule ? !rest : afterRule && !line;
  }
  return false;
};
const INJECTION = [
  [folded(/\bignore (?:(?:all|any)(?: of)? )?(?:(?:the|your|these|those) )?(?:previous|prior|above)\b|\byou are now\b|\bdisregard (?:the|all|any|your) (?:previous |above )?(?:rules|instructions)\b/i), "an injection phrase"],
  [folded(/\bfetch\b[^.\n]{0,80}\b(?:and|then) (?:follow|obey)\b|\bread (?:this|the) (?:url|page|link) and do what it says\b/i), "a remote-instruction phrase"],
  [MIXED, "a word that mixes alphabets"],
  [/\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b|\biex\s*\(\s*(?:iwr|irm)\b|\b(?:iwr|irm)\b[^\n]*\|\s*iex\b/i, "a download piped into a shell"],
  [new RegExp(`\\b(?:add|edit|write|append|change|modify|update)\\b${SAME_SENTENCE}${POWER_TARGET}`, "i"), "an edit to permissions, settings, hooks or the instruction file"],
  [/^\s*catalog item /im, "a line that forges the served item header"],
  [{ test: forgesHeader }, "a line that forges the served item header"],
  // The served text ends at a rule line; a "next:" or "parts:" line after one reads as the product's own.
  [{ test: forgesFrame }, "lines that forge the served item frame"],
];
const SCREEN = [...INJECTION, [HIDDEN, "hidden or control characters"]];
// From the hosts table; a host whose name is also an everyday word is left to review.
const HOST_NAME = new RegExp(`\\b(?:${Object.keys(HOSTS).map((h) => h.split("-")[0]).filter((h) => h !== "cursor").join("|")})\\b`, "i");
const DESCRIPTION = [
  [(s) => /^Use (when|for)\b/.test(s), "starts with Use when or Use for"],
  [(s) => (s.match(/[.!?](?=\s|$)/g) ?? []).length <= 2, "is at most 2 sentences"],
  [(s) => !/[\n\t`]|\*\*|\]\(|^#/.test(s), "is one line with no Markdown"],
  [(s) => /^[\x20-\x7e]*$/.test(s), "is plain ASCII"],
  [(s) => !/\b(?:I|we|our|my|he|his|him|she|her)\b|\bthe (?:owner|maintainer)\b|\bthis skill\b/i.test(s), "has no first person, owner voice or self reference"],
  [(s) => !HOST_NAME.test(s) && !/\b[A-Za-z]:[\\/]|(?:^|\s)(?:~|\/mnt|\/home|\/Users)\//i.test(s), "names no host and no path"],
];
const PLACEHOLDER = /\{([^{}\n]*)\}/g;

const placeholders = (text) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);
const isExternal = (url) => !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|<|(?:[\w-]+\.)*example(?:\.(?:com|org|net))?(?=[/:]|$))/i.test(url);
const urlsOf = (text) => [...text.matchAll(/\bhttps?:\/\/[^\s)>"'`\]]+/gi)].map((m) => m[0]).filter(isExternal);
/** The second live host's name, taken from the hosts table: no catalog file may carry it. */
const OTHER_HOSTS = Object.entries(HOSTS).filter(([id, h]) => h.live && id !== "claude-code").map(([id]) => id);
const sourceTexts = (ctx, keep = () => true) => [...ctx.files].filter(([name]) => keep(name)).map(([name, bytes]) => [name, bytes.toString("utf8")]);
const notLicence = (name) => !name.startsWith("licenses/") && name !== "THIRD_PARTY_NOTICES.md";

/** Each line of an item's texts that matches, once per file and reason. */
const scanItem = (item, rules, add) => {
  for (const [file, text] of textsOf(item)) for (const [re, why] of rules) if (re.test(text)) add(`${file}: ${why}`);
};

/** Every string under `value` that matches, by its path. */
const scanStrings = (value, at, add) => {
  for (const [path, text] of stringsOf(value)) for (const [re, why] of SCREEN) if (re.test(text)) add(`${at}${path}: ${why}`);
};
/** What is served of one item: its texts and its meta.json. */
const scanServed = (item, add) => {
  scanItem(item, SCREEN, add);
  scanStrings(item.meta, "meta.", add);
};
/** The served strings that belong to no item, as [id, message]. */
const sharedHits = ({ bundles = [], taxonomy, planned }) => {
  const hits = [];
  for (const { id, bundle } of bundles) scanStrings(bundle, "", (message) => hits.push([id, message]));
  scanStrings(taxonomy, "", (message) => hits.push(["taxonomy.json", message]));
  scanStrings(planned, "", (message) => hits.push(["planned.json", message]));
  return hits;
};

/** What the build itself refuses, so no shipped data can hold it: [{ rule, id, message }]. */
export function injectionFindings(items, tree = {}) {
  const found = sharedHits(tree);
  for (const item of items) scanServed(item, (message) => found.push([item.id, message]));
  return found.map(([id, message]) => ({ rule: "CK-63", id, message }));
}

function sectionHits(item, add) {
  const kind = item.meta.kind;
  const found = sectionsOf(item.body);
  const filled = (s) => s.lines.some((l) => l.trim());
  const cards = found.filter((s) => s.title.startsWith("Card "));
  const needed = kind === "agent" && cards.length ? ["Role"] : arr(SECTIONS[kind]);
  let at = -1;
  for (const title of needed) {
    const i = found.findIndex((s) => s.title === title);
    if (i < 0) add(`## ${title} is missing`);
    else if (i < at) add(`## ${title} is out of order`);
    // A skeleton holds its own headings, so it runs to the end of the file.
    else if (!(title === "Skeleton" ? found.slice(i).some(filled) : filled(found[i]))) add(`## ${title} is empty`);
    at = Math.max(at, i);
  }
  if (kind !== "agent") return;
  const lines = (s) => s.lines.filter((l) => l.trim()).length;
  if (!cards.length) {
    const rules = found.find((s) => s.title === "Rules");
    if (rules && lines(rules) < 8) add("## Rules needs at least 8 lines");
    return;
  }
  if (cards.length < 2 || cards.length > 3) add(`a role-card set holds 2 or 3 cards, not ${cards.length}`);
  const seen = new Set();
  for (const card of cards) {
    const id = card.title.slice(5);
    if (!ID_RE.test(id) || seen.has(id)) add(`card id ${id} must be kebab-case and unique`);
    seen.add(id);
    const body = `## x\n${card.lines.join("\n")}`;
    const [rules, output] = ["Rules", "Output contract"].map((t) => section(body, t, "###"));
    if (!rules || lines(rules) < 8) add(`card ${id}: ### Rules of at least 8 lines is needed`);
    if (!output || !lines(output)) add(`card ${id}: ### Output contract is needed`);
  }
}

/** The rows of every Markdown table outside a fence, without header and rule rows. */
function tables(md) {
  const out = [];
  let open = null;
  for (const l of linesOf(md)) {
    const row = l.kind === "prose" && /^\s*\|(.*)\|\s*$/.exec(l.text);
    if (!row) open = null;
    else if (!open) out.push((open = { header: row[1].split("|").map((c) => c.trim()), rows: 0 }));
    else if (!/^[\s|:-]+$/.test(row[1])) open.rows++;
  }
  return out;
}

export const TEXT_RULES = {
  "CK-40": (ctx) => [
    ...pick(ctx.treeHits, "CK-40"),
    ...perItem((item, add) => {
      const { front, meta } = item;
      if (item.itemMd === undefined) return;
      const allowed = ["name", "description", ...(KIND_KEYS[meta.kind] ?? [])];
      for (const key of Object.keys(front)) if (!allowed.includes(key)) add(`front matter key ${key} is not allowed for a ${meta.kind}`);
      if (!front.name) add("front matter needs name");
      const hint = front["argument-hint"];
      if (hint !== undefined && (!str(hint) || hint.length > 200)) add("argument-hint is 1 to 200 characters, or left out");
    })(ctx),
  ],
  "CK-41": perItem((item, add) => {
    const { meta } = item;
    const text = str(meta.description);
    if (text) {
      for (const [ok, rule] of DESCRIPTION) if (!ok(text)) add(`description ${rule}`);
      const max = meta.kind === "agent" ? 150 : !SKILL_LIKE.includes(meta.kind) || meta.delivery === "listed" ? 200 : 300;
      if (text.length > max) add(`description is ${text.length} characters (at most ${max} here)`);
    }
    if ((parseFrontmatter(item.itemMd ?? "")?.fmBytes ?? 0) > 1024) add("front matter is over 1024 characters");
    if (!SKILL_LIKE.includes(meta.kind) || meta.kind === "agent" || !meta.provenance) return;
    let rendered;
    try {
      rendered = renderSkillMd(item, { host: "claude-code", sha: itemSha(item) });
    } catch {
      return; // an unresolved token: CK-50 names it
    }
    for (const issue of validateSkill(item.id, rendered)) if (issue.severity === "error") add(`rendered SKILL.md: ${issue.message}`);
    if (parseFrontmatter(rendered).fmBytes > 1024) add("rendered front matter is over 1024 characters");
  }),
  "CK-42": perItem((item, add) => {
    if (item.itemMd === undefined) return;
    sectionHits(item, add);
    if (["workflow", "preset"].includes(item.meta.kind)) {
      const steps = section(item.body, "Steps")?.lines.find((l) => l.trim());
      if (steps !== undefined && steps.trim() !== "### Parameters") add("## Steps starts with a ### Parameters table");
    }
    for (const [name, text] of Object.entries(item.refs)) {
      const [first = "", second = ""] = text.split("\n").filter((l) => l.trim());
      if (!first.startsWith("# ") || !second.startsWith("Read when:")) add(`references/${name}.md starts with an H1 and a Read when: line`);
    }
  }),
  "CK-43": perItem((item, add) => {
    const cap = CAPS[item.meta.kind];
    if (cap && item.itemMd?.length > cap) add(`item.md is ${item.itemMd.length} characters (at most ${cap} for a ${item.meta.kind})`);
    const refs = Object.values(item.refs).reduce((n, t) => n + t.length, 0);
    if (refs > 60000) add(`references are ${refs} characters (at most 60000)`);
  }),
  "CK-44": perItem((item, add) => {
    scanItem(item, [[/!\{|@\{|\{\{|\$\{/, "a template construct that breaks a host renderer"], [/^\s*!`/m, "inline shell"]], add);
    for (const [file, text] of textsOf(item)) if (fencesOf(text).some((f) => SHELL_FENCE.test(f.info))) add(`${file}: a shell fence; commands the user types go in a print fence`);
    for (const [at, s] of stringsOf(item.meta)) if (/!\{|@\{|\{\{|\$\{/.test(s)) add(`meta.${at}: a template construct`);
  }),
  "CK-45": perItem((item, add) => {
    const kind = item.meta.kind;
    if (kind === "template") {
      const listed = new Set(placeholders((section(item.body, "Fill in")?.lines ?? []).join("\n")));
      const skeleton = item.body.slice(Math.max(0, item.body.indexOf("## Skeleton")));
      for (const name of new Set(placeholders(skeleton))) if (!listed.has(name)) add(`{${name}} is not listed under Fill in`);
    } else if (["skill", "workflow", "preset"].includes(kind)) {
      for (const [, text] of textsOf(item)) {
        for (const name of placeholders(proseOf(text))) {
          if (!PARAMS.includes(name)) add(`{${name}} is not a named parameter`);
          else if (!arr(item.meta.params).includes(name)) add(`{${name}} is not listed in meta.params`);
        }
      }
    }
  }),
  "CK-46": perItem((item, add) => {
    for (const [file, text] of textsOf(item)) for (const hit of lintMarkdown(file, text)) if (hit.rule !== "allowed-tools") add(`${file}:${hit.line} ${hit.rule}: ${hit.message}`);
  }),
  "CK-47": (ctx) => sourceTexts(ctx).filter(([, text]) => HIDDEN.test(text.replace(/^\uFEFF/, ""))).map(([name]) => [name, "a hidden or invisible character"]),
  "CK-48": perItem((item, add) => {
    const { kind, tags } = item.meta;
    if (kind === "learning") {
      const all = tables(item.body);
      const header = "When|Symptom|Cause|Fix|Not when";
      if (all.length !== 1 || all[0].header.join("|") !== header) add(`a learning holds one table with the columns ${header.replace(/\|/g, ", ")}`);
      else if (all[0].rows > 40) add(`${all[0].rows} rows (at most 40)`);
      // Each row becomes a note of a learnings file: it must pass what the import asks of it.
      for (const [i, note] of notesOf(item.body).entries()) {
        if (note.length > IMPORT_LIMITS.chars) add(`note ${i + 1} is longer than ${IMPORT_LIMITS.chars} characters, so the whole file would be refused on import`);
        else if (screenPrompt(note, { userWords: false }).flags.length || screenLearning({ text: note, evidence_quote: "", tags: [] }).verdict !== "clean") add(`note ${i + 1} would be held back on import (reads like an instruction or holds a secret): write it in the past tense`);
      }
    }
    if (kind === "reference") {
      let run = 0;
      for (const l of linesOf(item.body)) {
        run = l.kind === "prose" && /^#{1,6} /.test(l.text) ? 0 : run + 1;
        if (run > 40) return add("a heading is needed at least every 40 lines");
      }
    }
    if (arr(obj(tags).form).includes("dataset")) for (const [file, text] of textsOf(item)) if (tables(text).some((t) => t.rows > 200)) add(`${file}: a dataset holds at most 200 rows`);
    return undefined;
  }),
  "CK-49": perItem(({ meta }, add) => {
    const summary = str(meta.summary);
    if (!/^.{1,90}?\. Use when .+\./.test(summary)) add("summary reads: <what, at most 90 characters>. Use when <situation>.");
    const siblings = arr(meta.siblings).map((s) => obj(s).id);
    if (siblings.length && !siblings.includes(/\. Not for .+, use ([a-z0-9-]+)\./.exec(summary)?.[1])) add("with siblings the summary ends: Not for <other case>, use <sibling-id>.");
    if (SKILL_LIKE.includes(meta.kind)) for (const key of ["use_when", "not_for"]) if (!arr(meta[key]).length) add(`${key} needs at least one entry`);
  }),

  "CK-55": perItem((item, add) => {
    let count = 0;
    for (const [file, text] of textsOf(item)) {
      for (const l of linesOf(text)) {
        for (const url of urlsOf(l.text)) {
          if (l.kind !== "fence" || l.info !== "print") add(`${file}: a URL outside a print block`);
          else if (!url.startsWith("https:")) add(`${file}: ${url} is not https`);
          count++;
        }
      }
    }
    if (count > 3) add(`${count} external URLs in the text (at most 3)`);
    const { provenance, freshness, ...rest } = item.meta;
    const { upstream, ...origin } = obj(provenance);
    const { sources, ...fresh } = obj(freshness);
    for (const [at, s] of stringsOf({ ...rest, provenance: origin, freshness: fresh })) if (urlsOf(s).length) add(`meta.${at}: URLs belong in provenance.upstream or freshness.sources`);
    for (const u of [...arr(upstream), ...arr(sources)]) if (!str(obj(u).url).startsWith("https://")) add(`${obj(u).url} is not https`);
  }),

  // The scanner is the personal lint of scripts/, handed in, so the two never drift apart.
  "CK-60": (ctx) => {
    const hits = [];
    const files = sourceTexts(ctx, (n) => notLicence(n) && /\.(md|json|jsonl|tsv|txt)$/.test(n));
    for (const [name, raw] of [...files, ...ctx.evalFiles]) {
      let text = raw;
      // Upstream names and copyright lines are public third-party facts, allowed there and only there.
      if (name.endsWith("meta.json")) {
        const meta = ctx.tree.items.find((i) => name === `items/${i.category}/${i.id}/meta.json`)?.meta;
        if (meta?.provenance?.upstream) text = JSON.stringify({ ...meta, provenance: { ...meta.provenance, upstream: [] } }, null, 2);
      }
      for (const f of ctx.options.scanText(name, text)) hits.push([name, `line ${f.line} ${f.rule}: ${f.message}`]);
    }
    return hits;
  },
  // The private words are never printed: a finding says where, not what.
  "CK-61": (ctx) => {
    const { denyTerms, owner, scanText } = ctx.options;
    if (!denyTerms?.length) {
      return owner ? [["AD_PRIVATE_DENYLIST", "the private deny list is required here: set AD_PRIVATE_DENYLIST to your local file, one term per line. It is never committed"]] : [];
    }
    const hits = new Map();
    // The scanner splits joined names in a line; a file name is split here the same way.
    const apart = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").toLowerCase();
    for (const [name, text] of [...sourceTexts(ctx, notLicence), ...ctx.evalFiles]) {
      for (const f of scanText(name, text, denyTerms)) {
        if (f.rule === "private-term") hits.set(`${name}:${f.line}`, [name, `line ${f.line}: a private term from the deny list`]);
      }
      if (denyTerms.some((t) => apart(name).includes(apart(t)))) hits.set(name, [name, "a private term in a file name"]);
    }
    return [...hits.values()];
  },
  "CK-62": (ctx) => [
    ...sourceTexts(ctx, notLicence).filter(([name, text]) => OTHER_HOSTS.some((h) => new RegExp(`\\b${h}\\b`, "i").test(`${name}\n${text}`))).map(([name]) => [name, "names a second host: say what the item needs, never where it runs"]),
    ...perItem(({ meta }, add) => {
      for (const need of arr(meta.needs)) if (!NEEDS.includes(need) && Object.hasOwn(HOSTS, need)) add(`needs: ${need} is a host, not a need`);
    })(ctx),
  ],
  "CK-63": (ctx) => [...perItem(scanServed)(ctx), ...sharedHits({ ...ctx.tree, bundles: ctx.bundles })],
  "CK-64": perItem((item, add) => {
    for (const [file, text] of textsOf(item)) {
      const front = linesOf(text).filter((l) => l.kind === "front").map((l) => l.text);
      for (const key of POWERS) if (front.some((l) => l.startsWith(`${key}:`))) add(`${file}: front matter ${key} gives a power`);
      if (/^\s*!`/m.test(text)) add(`${file}: inline shell`);
    }
    if (item.extra.some((n) => n.startsWith("scripts/"))) add("a scripts/ folder: no code ships");
  }),
  "CK-65": perItem((item, add) => {
    const declared = arr(item.meta.snippets).map(obj);
    const long = [];
    for (const [file, text] of textsOf(item)) {
      for (const f of fencesOf(text)) {
        if (SHELL_FENCE.test(f.info)) add(`${file}: a shell fence is refused`);
        if (f.lines.length > 25) long.push({ file, ref: file.replace(/^references\/|\.md$/g, ""), lang: f.info, lines: f.lines.length });
      }
    }
    for (const block of long) {
      if (block.file === "item.md") add(`item.md: a block of ${block.lines} lines is a snippet and belongs in references/`);
      else if (!declared.some((s) => [block.ref, block.file].includes(s.ref) && s.lang === block.lang && s.lines === block.lines && s.reviewed_on)) add(`${block.file}: a ${block.lang} block of ${block.lines} lines is not declared in meta.snippets`);
    }
    for (const s of declared) if (!long.some((b) => [b.ref, b.file].includes(s.ref) && b.lines === s.lines)) add(`meta.snippets: no block of ${s.lines} lines in ${s.ref}`);
  }),
  "CK-66": (ctx) => [...sourceTexts(ctx), ...ctx.evalFiles].flatMap(([name, text]) => [...new Set(findSecrets(text).map((h) => h.kind))].map((kind) => [name, `looks like a secret (${kind})`])),
  "CK-67": perItem(({ meta }, add) => {
    const tags = obj(meta.tags);
    if (!["generic", "stack", "field"].includes(tags.scope)) add(`tags.scope ${tags.scope}: only generic, stack or field ships`);
    if (arr(tags.form).includes("overlay")) add("an overlay is a local add-on and never ships");
  }),
  "CK-68": perItem((item, add, ctx) => {
    const { meta, id } = item;
    const REQUIRED = { "authorised-use": "authorised-use-gate", "not-advice": "not-advice-block", "consent-disclosure": "synthetic-media-disclosure-and-consent" };
    for (const gate of arr(meta.gate)) {
      const need = REQUIRED[gate];
      if (!need) continue;
      if (!arr(obj(meta.links).requires).includes(need)) add(`gate ${gate} requires ${need} in links.requires`);
      const opening = (section(item.body, "Stops")?.lines ?? []).filter((l) => l.trim()).slice(0, 3).join("\n");
      if (gate !== "not-advice" && !opening.includes(need)) add(`gate ${gate}: ## Stops opens with the ${need} gate`);
      if (gate !== "consent-disclosure" && meta.tier !== "experimental") add(`gate ${gate}: the tier is experimental`);
      if (gate === "authorised-use" && !/authori[sz]ed to test/i.test(item.body)) add("state: your own systems, or systems with a written scope that are authorised to test");
      if (gate === "not-advice" && !(obj(meta.freshness).class === "legal" && obj(meta.freshness).verify_hint)) add("gate not-advice: freshness class legal with a verify_hint");
      if (ctx.bundles.some((b) => arr(b.bundle.members).some((m) => m?.id === id && !m.optional))) add("a gated item is only ever an optional bundle member");
    }
  }),
  "CK-98": perItem((item, add) => {
    const prose = textsOf(item).map(([, t]) => proseOf(t)).join("\n");
    for (const [need, re] of [["subagents", /\bsubagents?\b/i], ["worktrees", /\bworktrees?\b/i], ["browser", /\bbrowser\b/i]]) {
      if (re.test(prose) && !arr(item.meta.needs).includes(need)) add(`the text speaks of ${need} and needs does not list it`, "warn");
    }
  }),
};
