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

/** Quoted spans ("...", curly quotes, and markdown block quotes), longest first. */
function quotedSpans(text) {
  const t = String(text ?? "");
  const spans = [];
  for (const m of t.matchAll(/["\u201c\u201e\u00ab]([^"\u201d\u201c\u00bb]{1,4000})["\u201d\u00bb]/g)) spans.push(m[1]);
  // a block quote: consecutive lines that start with ">"
  let run = [];
  for (const line of t.split(/\r?\n/)) {
    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q) run.push(q[1]);
    else if (run.length) {
      spans.push(run.join(" "));
      run = [];
    }
  }
  if (run.length) spans.push(run.join(" "));
  return spans;
}

/** → the word count of the longest quoted span in a text (0 when there is none). */
export const longestQuote = (text) => quotedSpans(text).reduce((n, s) => Math.max(n, wordCount(s)), 0);

const SHELL_TAGS = /^(?:sh|bash|zsh|fish|shell|shellscript|console|terminal|powershell|pwsh|ps1|cmd|bat|batch|dos|sh-session|shell-session)$/i;
const COMMAND_LINE = /^\s*(?:\$|#!|sudo\b|curl\b|wget\b|npm\b|npx\b|pnpm\b|yarn\b|pip3?\b|brew\b|apt(?:-get)?\b|git\b|rm\b|chmod\b|chown\b|bash\b|sh\b|node\b|python3?\b|docker\b|kubectl\b|ssh\b|scp\b|powershell\b|Invoke-)/;

/** Does a text hold a fenced block of shell, or a fence with no language whose lines look like commands? Also an inline shell command (!`...`). */
export function holdsShell(text) {
  const t = String(text ?? "");
  if (/!\s?`{1,2}[^`\n]+`{1,2}/.test(t)) return true;
  const fence = /(^|\n)[ \t]*(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:\n[ \t]*\2[`~]*[ \t]*(?=\n|$)|$)/g;
  for (const m of t.matchAll(fence)) {
    const tag = m[3].trim().split(/[\s{]/)[0].replace(/^[.!]/, "");
    if (m[3].trim().startsWith("!")) return true;
    if (SHELL_TAGS.test(tag)) return true;
    if (!tag && m[4].split("\n").some((l) => COMMAND_LINE.test(l))) return true;
  }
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
