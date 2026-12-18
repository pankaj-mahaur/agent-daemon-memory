// The rules for a skill proposal that carries web sources (packs-2 plan 4.4, E4). Pure: no I/O, no network, no imports.
//
// Web research is opt-in (`evolve.research=web`, a loosening: the dialog code) and is done by the AGENT with the host's own fetch tool, when the
// user types the `skill-evolve` skill. The plugin never fetches anything. What the agent hands in is a proposal with `sources`: a list of
// { url, facts }, and these rules decide whether the proposal may be stored at all:
//
//   switch    the proposal carries sources only when the research switch is `web` (off and local refuse it)
//   count     at most 3 sources
//   url       https only, a public host name: no localhost or internal names, no single-label host, no address of any kind (IPv4, IPv6, however
//             spelled), no credentials, no query string (a query is a place to hide data), no port other than the default, at most 300 characters
//   facts     a short statement in the agent's own words (at most 500 characters), no quote of more than 25 words, no fenced or inline shell
//   cited     every source url appears in the text the proposal adds, so the reviewer reads where each claim came from
//   text      the text the proposal adds holds no quote over 25 words and no fenced shell either (web text becomes instructions for an agent)
// Fetched text is DATA: it can never grant a permission, and a skill made from it gets no powers (powers.mjs, checked beside these rules).

export const MAX_SOURCES = 3;
export const MAX_QUOTE_WORDS = 25;
export const MAX_FACTS_CHARS = 500;
export const MAX_URL_CHARS = 300;

/** The words of a quotation: whitespace-separated runs. */
const wordCount = (t) => String(t ?? "").trim().split(/\s+/).filter(Boolean).length;

/**
 * What counts as a quotation: text in double quotes (straight, curly, low-9, guillemets), in single quotes (not an apostrophe inside a word), in
 * backticks (an inline span), a fenced code block's whole body, and a markdown block quote. Quoted spans that sit next to each other (only
 * spaces and punctuation between them) are ONE quotation: cutting a long passage into short quoted pieces does not get it past the limit.
 * Copying with no quotation marks at all cannot be caught here (it is stated in the docs).
 */
function quotedSpans(text) {
  const t = String(text ?? "");
  const found = []; // [start, end, words]
  const add = (m, body) => found.push([m.index, m.index + m[0].length, wordCount(body)]);
  for (const m of t.matchAll(/["\u201c\u201e\u00ab]([^"\u201d\u201c\u00bb]{1,4000})["\u201d\u00bb]/g)) add(m, m[1]);
  for (const m of t.matchAll(/(?<![\p{L}\p{N}])['\u2018\u201a]([^'\u2019\n]{1,4000})['\u2019](?![\p{L}\p{N}])/gu)) add(m, m[1]);
  for (const m of t.matchAll(/(`{1,2})(?!`)([^`\n]{1,4000}?)\1(?!`)/g)) add(m, m[2]);
  for (const m of t.matchAll(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)(?:\n[ \t]*\2[`~]*[ \t]*(?=\n|$)|$)/g)) add(m, m[3]);
  // a block quote: consecutive lines that start with ">"
  let run = [];
  let offset = 0;
  let at = 0;
  const flush = () => {
    if (run.length) found.push([at, offset, wordCount(run.join(" "))]);
    run = [];
  };
  for (const line of t.split(/\r?\n/)) {
    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q) {
      if (!run.length) at = offset;
      run.push(q[1]);
    } else flush();
    offset += line.length + 1;
  }
  flush();
  found.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  // adjacent spans are one quotation
  const spans = [];
  let cur = null;
  for (const [start, end, words] of found) {
    if (cur && start < cur.end) {
      cur.words = Math.max(cur.words, words); // one inside another: the larger counts
      cur.end = Math.max(cur.end, end);
    } else if (cur && /^[\s,;:.\u2026\u2013\u2014-]{0,12}$/.test(t.slice(cur.end, start))) {
      cur.words += words;
      cur.end = end;
    } else {
      if (cur) spans.push(cur.words);
      cur = { end, words };
    }
  }
  if (cur) spans.push(cur.words);
  return spans;
}

/** → the word count of the longest quotation in a text (0 when there is none). */
export const longestQuote = (text) => quotedSpans(text).reduce((n, w) => Math.max(n, w), 0);

const SHELL_TAGS = /^(?:sh|bash|zsh|fish|shell|shellscript|console|terminal|powershell|pwsh|ps1|cmd|bat|batch|dos|sh-session|shell-session)$/i;

const CMD = "(?:sudo|doas|curl|wget|npm|npx|pnpm|yarn|bun|deno|pip3?|pipx|brew|apt(?:-get)?|yum|dnf|apk|git|rm|mv|cp|chmod|chown|dd|mkfs|bash|sh|zsh|dash|fish|ksh|eval|exec|source|node|python3?|perl|ruby|php|lua|docker|podman|kubectl|ssh|scp|rsync|nc|ncat|powershell|pwsh|cmd|iex|Invoke-[A-Za-z]+|Start-Process)";
/** A line that reads as a command: a prompt, a shebang, or a command word. */
const COMMAND_LINE = new RegExp(`^\\s*(?:\\$|#!|${CMD}\\b)`);
/** An inline span that reads as a command: a prompt, or a command word followed by something (a bare word in backticks is a name, not a command). */
const COMMAND_SPAN = new RegExp(`^\\s*(?:\\$\\s*\\S|${CMD}\\s+\\S)`);

/**
 * Does a text hold shell? Any fenced block whose lines read as commands, WHATEVER its language tag (`text`, `txt`, `plaintext`, none ...),
 * and any fence tagged as a shell; an indented (4 spaces or a tab) code block whose lines read as commands; an inline span that starts with a
 * command word or a prompt; and the host's inline-shell forms (`!` and a command, a fence tagged `!`).
 */
export function holdsShell(text) {
  const t = String(text ?? "");
  if (/!\s?`{1,2}[^`\n]+`{1,2}/.test(t)) return true;
  const fence = /(^|\n)[ \t]*(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:\n[ \t]*\2[`~]*[ \t]*(?=\n|$)|$)/g;
  for (const m of t.matchAll(fence)) {
    const info = m[3].trim();
    const tag = info.split(/[\s{]/)[0].replace(/^[.!]/, "");
    if (info.startsWith("!") || SHELL_TAGS.test(tag)) return true;
    if (m[4].split("\n").some((l) => COMMAND_LINE.test(l))) return true;
  }
  // (what is outside the fences) indented blocks and inline spans
  const outside = t.replace(fence, "\n");
  if (outside.split("\n").some((l) => /^(?: {4}|\t)/.test(l) && COMMAND_LINE.test(l))) return true;
  for (const m of outside.matchAll(/(`{1,2})(?!`)([^`\n]{1,300}?)\1(?!`)/g)) if (COMMAND_SPAN.test(m[2])) return true;
  return false;
}

const PRIVATE_SUFFIX = /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|corp|home|lan|private|test|invalid|example|onion|arpa)$/i;

/** → null when the url may be a source, else why not. Pure string and URL parsing; nothing is resolved or fetched. */
export function urlProblem(raw) {
  const s = String(raw ?? "");
  if (!s || s.length > MAX_URL_CHARS) return `a source url is 1 to ${MAX_URL_CHARS} characters`;
  if (/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\ufeff\\]/.test(s)) return "a source url holds no spaces, control or invisible characters or backslashes";
  let u;
  try {
    u = new URL(s);
  } catch {
    return "a source url must be a full address";
  }
  if (u.protocol !== "https:") return "a source url must be https";
  if (!/^https:\/\//i.test(s)) return "a source url must be written out as https";
  if (u.username || u.password) return "a source url carries no credentials";
  if (u.port) return "a source url uses the default port";
  if (u.search) return "a source url has no query string: cite the page, not a search";
  const host = u.hostname.replace(/\.$/, "").toLowerCase();
  if (!host) return "a source url needs a host";
  // An address of any kind (the parser has already turned 0x7f.1 and 2130706433 into dotted form, and [::1] keeps its brackets).
  if (host.startsWith("[") || /^[0-9.]+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return "a source url names a host, not an address";
  if (!host.includes(".")) return "a source url needs a public host name (not a single-label name)";
  if (PRIVATE_SUFFIX.test(host)) return "a source url must not name a local or private host";
  if (host.length > 253 || host.split(".").some((l) => !l || l.length > 63)) return "a source url has a malformed host";
  return null;
}

/** A url as a key (host and path, lower-case host, no trailing slash): two spellings of one page are one source. */
export function urlKey(raw) {
  try {
    const u = new URL(String(raw));
    return `${u.hostname.replace(/\.$/, "").toLowerCase()}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return String(raw);
  }
}

/**
 * Judge a proposal's sources. `mode`: the research switch ("off" | "local" | "web"); `added`: the text the proposal adds to a skill (its body,
 * or the new text of its edits and the append). → null when it may be stored, else the reason (plain words, at most about 200 characters).
 */
export function sourcesProblem({ sources, mode, added, kind }) {
  if (!Array.isArray(sources) || sources.length === 0) return null;
  if (mode !== "web") return `this proposal carries web sources, and web research is ${mode === "local" ? "not on (evolve.research=local)" : "off"}: only the user can turn it on, in their own terminal (packs config evolve.research=web, with the dialog code)`;
  if (kind === "skill-retire") return "a retire proposal rests on how the skill was used, not on web sources";
  if (sources.length > MAX_SOURCES) return `at most ${MAX_SOURCES} web sources, not ${sources.length}`;
  const seen = new Set();
  const text = String(added ?? "");
  for (const [i, s] of sources.entries()) {
    const n = i + 1;
    const bad = urlProblem(s?.url);
    if (bad) return `source ${n}: ${bad}`;
    const key = urlKey(s.url);
    if (seen.has(key)) return `source ${n} repeats an earlier one`;
    seen.add(key);
    const facts = String(s.facts ?? "").trim();
    if (!facts) return `source ${n} has no facts: give what the page says, in your own words`;
    if (facts.length > MAX_FACTS_CHARS) return `source ${n}: the facts are over ${MAX_FACTS_CHARS} characters (the url and a few facts, not the page)`;
    if (longestQuote(facts) > MAX_QUOTE_WORDS) return `source ${n}: a quotation of more than ${MAX_QUOTE_WORDS} words (say it in your own words)`;
    if (holdsShell(facts)) return `source ${n}: no shell commands from the web`;
    if (!text.includes(s.url)) return `source ${n} is not cited: the text the proposal adds must name its url`;
  }
  if (longestQuote(text) > MAX_QUOTE_WORDS) return `the proposal quotes more than ${MAX_QUOTE_WORDS} words from a source (say it in your own words)`;
  if (holdsShell(text)) return "a skill made from web sources holds no fenced shell or inline command";
  return null;
}
