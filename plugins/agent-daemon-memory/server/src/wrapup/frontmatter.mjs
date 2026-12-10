// A strict reader of a SKILL.md front matter, for the skill-powers screen (screen.mjs). Not a YAML parser: the repository
// has none, and a heavy one would parse more than the screen may trust. It reads only the top-level KEYS of the block and
// refuses every YAML form that can make a key mean something other than what it looks like:
//
//   quoted keys           "hooks": and 'allowed-tools': (decoded, escapes included: "\x68ooks" is hooks)
//   merge keys            <<: pulls the keys of another mapping in
//   anchors and aliases   &a / *a / tags (!!x), at the start of a value or a list item or inside a flow collection
//   flow mappings         { ... } or [ ... ] as the whole block, or a line that isn't `key: value`
//   complex keys          `? key`
//   tabs, duplicate keys  a repeated key is read differently by different parsers
//
// What is left is judged by name: the powers a skill may not gain without the user seeing it (hooks, allowed-tools, context,
// agent, shell), a short list of keys that change nothing (name, description, ...), and everything else, which is flagged.

/** Keys that add a power. The value is the name the review prints. */
export const POWER_KEYS = new Map([
  ["allowed-tools", "allowed-tools"],
  ["hooks", "hooks"],
  ["context", "context"],
  ["agent", "agent"],
  ["shell", "shell"]
]);
/** Keys a proposal may carry: they name or describe the skill, or say how it is offered. */
export const SAFE_KEYS = new Set(["name", "description", "license", "metadata", "version", "compatibility", "when-to-use", "argument-hint", "disable-model-invocation", "user-invocable"]);

const normKey = (k) => String(k).trim().toLowerCase().replace(/_/g, "-");

const ESC = { 0: "\0", a: "\x07", b: "\b", t: "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\u0085", _: "\u00a0", L: "\u2028", P: "\u2029" };

/** The text of a double-quoted YAML scalar's inside, escapes decoded; null when it has an escape this reader doesn't know. */
function unescapeDouble(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = s[++i];
    if (n in ESC) out += ESC[n];
    else if (n === "x" || n === "u" || n === "U") {
      const len = n === "x" ? 2 : n === "u" ? 4 : 8;
      const hex = s.slice(i + 1, i + 1 + len);
      if (!new RegExp(`^[0-9A-Fa-f]{${len}}$`).test(hex)) return null;
      const cp = parseInt(hex, 16);
      if (cp > 0x10ffff) return null;
      out += String.fromCodePoint(cp);
      i += len;
    } else return null;
  }
  return out;
}

const PLAIN_KEY = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)[ \t]*:(?:[ \t]+(.*)|$)/;
const QUOTED_KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')[ \t]*:(?:[ \t]+(.*)|$)/;
// A value or list item may not start with an anchor, an alias or a tag (a plain scalar can't start with one: it is YAML's own syntax).
const SYNTAX_START = /^(?:-[ \t]+)*[&*!]/;
const FLOW_SYNTAX = /[[{,][ \t]*[&*!]/;

/**
 * The front matter of a SKILL.md text, read strictly.
 * → { present, keys: string[] (normalised, in order), powers: string[], unknown: string[], problems: string[] }
 */
export function parseFrontMatter(text) {
  const t = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const out = { present: false, keys: [], powers: [], unknown: [], problems: [] };
  const open = /^[ \t\n]*---[ \t]*\n/.exec(t);
  if (!open) return out;
  out.present = true;
  const rest = t.slice(open[0].length);
  // The block closes at a `---` line only. A `...` is a document end marker some parsers honour and others don't: it is flagged, never a boundary.
  const close = /^---[ \t]*$/m.exec(rest);
  const fm = close ? rest.slice(0, close.index) : rest;
  if (!close) out.problems.push("the front matter never closes");
  const seen = new Set();
  const problem = (m) => {
    if (!out.problems.includes(m)) out.problems.push(m);
  };
  const lines = fm.split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  // The keys sit at the indent of the first key line: a root mapping indented as a whole is valid YAML, and every line at that
  // indent is a key, not a continuation.
  const first = lines.find((l) => !/^\s*(#.*)?$/.test(l));
  const base = first === undefined ? 0 : /^[ ]*/.exec(first)[0].length;
  let blockAt = null; // the indent of the line that opened a block scalar (| or >): deeper lines are its text, not syntax
  for (const raw of lines) {
    const line = raw;
    if (/^\s*(#.*)?$/.test(line)) continue;
    if (/^[ \t]*\t/.test(line)) problem("a tab in the front matter's indentation");
    const indent = /^[ ]*/.exec(line)[0].length;
    if (blockAt !== null) {
      if (indent > blockAt) continue; // text of a block scalar: any character is data
      blockAt = null;
    }
    if (/^\.\.\.(?:[ \t]|$)/.test(line.trimStart())) {
      problem("a YAML document end marker (...)");
      continue;
    }
    const opensBlock = /(?:^|[:\s-])[|>][+-]?\d?[+-]?[ \t]*(?:#.*)?$/.test(line);
    if (indent < base) {
      problem("front matter lines indented less than its first key");
      continue;
    }
    if (indent > base) {
      // A continuation (an indented value, a list item, a nested key).
      const body = line.trim();
      if (SYNTAX_START.test(body) || /^[^\s:]+[ \t]*:[ \t]+[&*!]/.test(body)) problem("a YAML anchor, alias or tag");
      if (/^["']?<<["']?[ \t]*:/.test(body)) problem("a YAML merge key (<<)");
      if (/^\?(?:[ \t]|$)/.test(body)) problem("a YAML complex key (?)");
      if (opensBlock) blockAt = indent;
      continue;
    }
    const kl = line.slice(base);
    if (/^[{[]/.test(kl)) {
      problem("a flow mapping or list at the top of the front matter");
      continue;
    }
    if (/^\?(?:[ \t]|$)/.test(kl)) {
      problem("a YAML complex key (?)");
      continue;
    }
    if (/^<<[ \t]*:/.test(kl) || /^["']<<["'][ \t]*:/.test(kl)) {
      problem("a YAML merge key (<<)");
      continue;
    }
    let key;
    let value;
    let m = PLAIN_KEY.exec(kl);
    if (m) {
      key = m[1];
      value = m[2] ?? "";
    } else if ((m = QUOTED_KEY.exec(kl))) {
      const q = m[1];
      key = q[0] === '"' ? unescapeDouble(q.slice(1, -1)) : q.slice(1, -1).replace(/''/g, "'");
      value = m[2] ?? "";
      if (key === null) {
        problem("a quoted key with an escape this screen can't read");
        continue;
      }
    } else {
      problem("a front matter line this screen can't read as `key: value`");
      continue;
    }
    if (SYNTAX_START.test(value.trim()) || (/^[[{]/.test(value.trim()) && FLOW_SYNTAX.test(value))) problem("a YAML anchor, alias or tag");
    if (/^[|>][+-]?\d?[+-]?[ \t]*(?:#.*)?$/.test(value.trim())) blockAt = indent;
    const k = normKey(key);
    if (k === "<<") {
      problem("a YAML merge key (<<)");
      continue;
    }
    if (seen.has(k)) problem(`the key ${k} twice`);
    seen.add(k);
    out.keys.push(k);
    if (POWER_KEYS.has(k)) out.powers.push(POWER_KEYS.get(k));
    else if (!SAFE_KEYS.has(k)) out.unknown.push(k);
  }
  return out;
}

const HYPHENS = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g;
const NORM_POWERS = [
  ["allowed-tools", /(?<![a-z0-9])allowed[-_ ]?tools["']?[ \t]*:/i],
  ["hooks", /(?<![a-z0-9])hooks["']?[ \t]*:/i],
  ["context", /(?<![a-z0-9])context["']?[ \t]*:/i],
  ["agent", /(?<![a-z0-9])agent["']?[ \t]*:/i],
  ["shell", /(?<![a-z0-9])shell["']?[ \t]*:/i],
];

/**
 * The powers a text names after the YAML spellings of a key are folded away: escapes decoded ("allowed\x2dtools"), compatibility forms and
 * hyphen look-alikes folded, invisible characters dropped, an anchor or a tag before a key dropped (`&k allowed-tools:`, `!!str allowed-tools:`),
 * a `? key` complex key and a value on the next line (`allowed-tools` newline `: Bash`) joined up, and a key inside a flow mapping read as
 * a key (`{allowed-tools: Bash}`). A second reading beside the strict front matter reader: whatever either one finds is a power.
 */
export function foldedPowers(text) {
  const t = foldText(text);
  return NORM_POWERS.filter(([, re]) => re.test(t)).map(([name]) => name);
}

/** The text with the YAML spellings folded away (see foldedPowers). `keepCase`: leave the case (a value is compared as written). */
function foldText(text, keepCase = false) {
  let t = String(text ?? "")
    .replace(/\\x([0-9a-fA-F]{2})|\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{8})/g, (_, a, b, c) => {
      const cp = parseInt(a ?? b ?? c, 16);
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .normalize("NFKC")
    .replace(/[\p{Cf}\u00ad]/gu, "")
    .replace(HYPHENS, "-")
    .replace(/\r\n?/g, "\n");
  if (!keepCase) t = t.toLowerCase();
  return t.replace(/\n[ \t]*:/g, ":").replace(/(^|[\s{,\[])[&!][^\s:,{}\[\]]*[ \t]+/gm, "$1").replace(/(^|\n)[ \t]*\?[ \t]+/g, "$1");
}

/** The block between the `---` lines of a file's front matter, or "" (an unclosed one reads to the end). */
export const frontMatterBlock = (text) => {
  const t = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const open = /^[ \t\n]*---[ \t]*\n/.exec(t);
  if (!open) return "";
  const rest = t.slice(open[0].length);
  const close = /^---[ \t]*$/m.exec(rest);
  return close ? rest.slice(0, close.index) : rest;
};

// ---- what a file's powers are, and how they change -------------------------------------------------------------------------------

const POWER_NAMES = ["allowed-tools", "hooks", "context", "agent", "shell"];
const PREV_LINE = /(?:^|\n)[ \t]*/.source;
const LINE_START_POWERS = [
  ["allowed-tools", new RegExp(`${PREV_LINE}["']?allowed[-_ ]?tools["']?[ \\t]*:`, "gi")],
  ["hooks", new RegExp(`${PREV_LINE}["']?hooks["']?[ \\t]*:`, "gi")],
  ["context", new RegExp(`${PREV_LINE}["']?context["']?[ \\t]*:`, "gi")],
  ["agent", new RegExp(`${PREV_LINE}["']?agent["']?[ \\t]*:`, "gi")],
  ["shell", new RegExp(`${PREV_LINE}["']?shell["']?[ \\t]*:`, "gi")],
];

/** The value that follows a key: the rest of its line and the lines under it (indented, or list items), whitespace collapsed. */
function valueAfter(text, at) {
  const lines = text.slice(at).split("\n");
  const out = [lines[0]];
  for (const l of lines.slice(1)) {
    if (/^[ \t]+\S/.test(l) || /^-[ \t]/.test(l)) out.push(l);
    else if (!l.trim()) continue;
    else break;
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}

/** Every command a file runs inline: `!`cmd``, a double-tick form, a `! ` before the tick, and a ```! block (the text up to its close). */
export function shellCommands(text) {
  const t = String(text ?? "").replace(/\r\n?/g, "\n");
  const out = new Set();
  for (const m of t.matchAll(/!\s?(`{1,2})([\s\S]+?)\1/g)) out.add(m[2].replace(/\s+/g, " ").trim());
  for (const m of t.matchAll(/`{3,}[ \t]*!([\s\S]*?)(?:`{3,}|$)/g)) out.add(m[1].replace(/\s+/g, " ").trim() || "(empty block)");
  return out;
}

/**
 * Each power a file carries and its value(s): Map name → Set of normalised values. Read from every `---` delimited block (a second document or
 * a later block counts: the first reads the key anywhere in a line, as foldedPowers does, the others at the start of a line) and from the strict
 * reader's list (a power it names that the folded reading did not see has the value "").
 */
export function powerValues(text) {
  const t = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const out = new Map();
  const add = (name, v) => {
    if (!out.has(name)) out.set(name, new Set());
    out.get(name).add(v);
  };
  const segs = t.split(/^[ \t]*---[ \t]*$/m);
  segs.forEach((seg, i) => {
    if (i === 0 && segs.length > 1 && !seg.trim()) return;
    const folded = foldText(seg, true);
    if (i <= 1) {
      for (const [name, re] of NORM_POWERS) for (const m of folded.matchAll(new RegExp(re.source, "gi"))) add(name, valueAfter(folded, m.index + m[0].length));
    } else {
      for (const [name, re] of LINE_START_POWERS) for (const m of folded.matchAll(re)) add(name, valueAfter(folded, m.index + m[0].length));
    }
  });
  for (const n of parseFrontMatter(t).powers) if (!out.has(n)) add(n, "");
  return out;
}

/**
 * What a change adds to a file's powers: [{ name, how: "adds" | "changes" }] for every power (allowed-tools, hooks, context, agent, shell) that the
 * result carries with a value the file did not, and for inline shell any command the file did not run. A power that is only removed, or kept
 * as it was, is not listed. `how` is "changes" when the file already carried that power with another value.
 */
export function powerChanges(baseText, resultText) {
  const a = powerValues(baseText);
  const b = powerValues(resultText);
  const out = [];
  for (const name of POWER_NAMES) {
    const had = a.get(name);
    const now = b.get(name);
    if (!now) continue;
    const fresh = [...now].filter((v) => !had?.has(v));
    if (fresh.length) out.push({ name, how: had && had.size ? "changes" : "adds" });
  }
  const ran = shellCommands(baseText);
  const fresh = [...shellCommands(resultText)].filter((c) => !ran.has(c));
  if (fresh.length) out.push({ name: "inline shell", how: ran.size ? "changes" : "adds" });
  return out;
}
