// The rules for a skill proposal that carries web sources (packs-2 plan 4.4, E4). Pure: no I/O, no network, no imports.
//
// Web research is opt-in (`evolve.research=web`, a loosening: the user's own terminal) and is done by the AGENT with the host's own fetch tool, when the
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
  for (const m of t.matchAll(/(?<![\p{L}\p{N}])['\u2018\u201a]([^'\u2019]{1,4000})['\u2019](?![\p{L}\p{N}])/gu)) add(m, m[1]);
  for (const m of t.matchAll(/<(pre|code|kbd)\b[^>]*>([\s\S]{0,4000}?)<\/\1\s*>/gi)) add(m, m[2].replace(/<[^>]*>/g, " "));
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
export const longestQuote = (text) => quotedSpans(normalizeText(text)).reduce((n, w) => Math.max(n, w), 0);

const SHELL_TAGS = /^(?:sh|bash|zsh|fish|shell|shellscript|console|terminal|powershell|pwsh|ps1|cmd|bat|batch|dos|sh-session|shell-session)$/i;

// ---- shell ---------------------------------------------------------------------------------------------------------------------------------------
// This DETECTS COMMON SHELL COMMAND FORMS. It is defence in depth, not a proof that a text holds no command: the user reviews every proposal.
//
// Before anything is matched the text is normalised: NFKC (so full-width and other look-alike letters read as plain ones), zero-width and other
// format characters removed (U+200B-U+200F, U+2060, U+FEFF, the whole Cf category), and a backslash line continuation joined.
//
// Three kinds of place are read, each with its own strictness:
//   block   a fenced block (whatever its language tag), an indented block, HTML <pre>/<script>/<style> (an unclosed one reads to the end): a line may be a
//           bare command word
//   span    an inline code span of any length (one-line triple-backtick spans too) and HTML <code>/<kbd>: a command word needs an argument
//   prose   EVERY line of the text (plain lines, block quotes, table cells, link and image text, comments): only forms that are commands wherever
//           they stand (see proseRuns), so a sentence about commands stays fine
// A command is looked for in every segment of a line (after `&&`, `||`, `;`, `|`, `$(`, a backtick, a parenthesis), in any case, behind a path
// prefix, wrappers (env, sudo, nohup, exec, command, xargs, time ...), assignments and quotes. A command word that is also an English word
// (`source`, `node`, `fish` ...) needs an argument that looks like one (a flag, a path, a URL, a variable, a file name) or a chain on the line.

const CMD_WORDS = new Set(("sudo doas curl wget npm npx pnpm pnpx bunx yarn bun deno pip pip3 pipx uvx brew apt apt-get yum dnf apk git rm mv cp chmod chown dd mkfs bash sh zsh dash fish ksh csh tcsh " +
  "eval exec source node python python3 perl ruby php lua docker podman kubectl ssh scp rsync nc ncat netcat telnet powershell pwsh cmd iex iwr irm invoke-expression invoke-webrequest invoke-restmethod " +
  "start-process remove-item set-executionpolicy new-object add-type start-bitstransfer certutil bitsadmin mshta rundll32 regsvr32 wscript cscript osascript busybox").split(" "));
/** Command words that are also plain English: they count only with an argument that looks like one (see looksLikeArgs). */
const AMBIGUOUS = new Set("source node exec ruby perl php lua fish dash cmd dd nc".split(" "));
/** Words that are commands only with one of these subcommands (`make install`, `cargo install`). */
const WITH_SUBCOMMAND = { make: ["install"], cargo: ["install", "run"], go: ["install", "run", "get"], gem: ["install"], uv: ["run", "pip", "tool"], bundle: ["install", "exec"], cpan: ["install"], conda: ["install", "run"] };
const WRAPPERS = new Set("env sudo doas nohup exec command xargs time nice ionice timeout stdbuf setsid builtin watch strace chroot".split(" "));
const INTERPRETERS = "(?:sh|bash|zsh|dash|ksh|csh|tcsh|fish|iex|invoke-expression|python3?|node|perl|ruby|php|powershell|pwsh|cmd)";
/** `| sh`, `| sudo bash`, `| /usr/bin/python3 -`, `|iex`: anywhere in a line. */
const PIPE_TO_INTERPRETER = new RegExp(`\\|\\s*(?:(?:sudo|env|doas)\\s+(?:-\\S+\\s+)*)?(?:[^\\s|]*[\\\\/])?${INTERPRETERS}(?![\\w-])`, "i");
const SCRIPT_PATH = /^\.{1,2}[\\/](?:\S*[\\/])?(?:[^\s.\\/][^\s\\/]*\.(?:sh|bash|zsh|ps1|bat|cmd|py|rb|pl|php)|[^\s.\\/]+)$/i;
const ABS_SCRIPT = /^(?:[a-z]:)?[\\/](?:\S*[\\/])?[^\s\\/]+\.(?:sh|bash|zsh|ps1|bat|cmd|py|rb|pl|php)$/i;
const BIN_PATH = /^\/(?:usr\/)?(?:local\/)?s?bin\/\S+$/;

const unquote = (t) => t.replace(/^["'`]+|["'`]+$/g, "");

/** Does an argument list read as arguments rather than English words: a flag, a path or file name, a URL, a variable or an assignment? */
const looksLikeArgs = (rest) => rest.some((t) => /^-/.test(t) || /[\\/~$=]/.test(t) || /:\/\//.test(t) || /\.\w/.test(t));

/** The command a segment runs, or null: its first word after variable assignments, wrappers (and their flags), quotes and a path prefix. */
function commandOf(segment, { chained = false } = {}) {
  const tokens = segment.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  let afterWrapper = false;
  let privileged = false;
  while (i < tokens.length) {
    const t = unquote(tokens[i]);
    if (/^[A-Za-z_][\w]*=/.test(t)) i++;
    else if (afterWrapper && (t.startsWith("-") || /^\d+[smhd]?$/.test(t))) i++;
    else if (WRAPPERS.has(t.toLowerCase().replace(/^.*[\\/]/, ""))) {
      afterWrapper = true;
      if (/^(?:.*[\\/])?(?:sudo|doas)$/i.test(t)) privileged = true;
      i++;
    } else break;
  }
  const first = tokens[i] && unquote(tokens[i]);
  if (!first) return null;
  const rest = tokens.slice(i + 1).map(unquote);
  const base = first.toLowerCase().replace(/^.*[\\/]/, "").replace(/\.(?:exe|cmd|bat)$/, "");
  // (a command behind a wrapper is an invocation by itself: `exec sh`, `sudo bash`)
  const args = rest.length + (afterWrapper ? 1 : 0);
  if (privileged) return { cmd: base, args };
  if (CMD_WORDS.has(base) || /^invoke-[a-z]+$/.test(base)) {
    if (AMBIGUOUS.has(base) && !afterWrapper && rest.length > 0 && !chained && !looksLikeArgs(rest)) return null;
    return { cmd: base, args };
  }
  if (first === "." && rest.length > 0) return { cmd: ".", args }; // `. ./env.sh`
  const sub = Object.hasOwn(WITH_SUBCOMMAND, base) ? WITH_SUBCOMMAND[base] : null;
  if (sub && rest[0] && sub.includes(rest[0].toLowerCase())) return { cmd: base, args };
  if (SCRIPT_PATH.test(first) || ABS_SCRIPT.test(first)) return { cmd: first, args: args + 1 }; // running a script path is an invocation by itself
  if (BIN_PATH.test(first)) return { cmd: first, args };
  return null;
}

/** The segments of a line: split at command separators. */
const segmentsOf = (line) => String(line).split(/&&|\|\||[;|&\n()`{}]|\$\(/);

/**
 * The forms that are commands wherever they stand, so they are read in plain prose too: a pipe into an interpreter; a download piped or chained into
 * something (curl, wget, iwr, irm ... then `|`, `&&`, `;`, or `-o file`); eval or source of a substitution; an interpreter's -c / -e with code; sudo
 * with a command; rm -rf; chmod +x; a prompt marker (`$`, `%`, `PS>`, `#`) before a command word.
 */
function proseRuns(line) {
  const t = String(line);
  if (PIPE_TO_INTERPRETER.test(t)) return true;
  if (/\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|;&\n]*?\s(?:https?:\/\/|-\S)[^\n]*?(?:\||&&|;|\s-o\s|\s-O\b)/i.test(t)) return true;
  if (/(?:\b(?:eval|source)|(?:^|\s)\.)\s+["']?(?:\$\(|`|<\()/i.test(t)) return true;
  if (/\b(?:python3?|node|perl|ruby|php|bash|sh|zsh|dash|pwsh|powershell)\s+(?:-\S+\s+)*-[ceE]\s*\S/i.test(t)) return true;
  if (new RegExp(`\\bsudo\\s+(?:-\\S+|[/.~]\\S*|${[...CMD_WORDS].filter((w) => !AMBIGUOUS.has(w) || w === "sudo").join("|")})(?![\\w-])`, "i").test(t)) return true;
  if (/\brm\s+(?:-[a-z]*[rf][a-z]*|--(?:recursive|force))\b/i.test(t)) return true;
  if (/\bchmod\s+(?:-\S+\s+)*(?:[ugoa]*[+=][rwxst]*x|[0-7]{3,4})\b/i.test(t)) return true;
  const prompt = /^\s*(?:\$|%|PS(?:\s[^>\n]*)?>|#)\s+(\S.*)$/.exec(t);
  if (prompt) {
    for (const seg of segmentsOf(prompt[1])) {
      const c = commandOf(seg, { chained: segmentsOf(prompt[1]).filter((x) => x.trim()).length > 1 });
      if (c && c.args > 0) return true;
    }
  }
  return false;
}

/**
 * Does one line run a command? `mode`: "block" (a line of a block: a bare command word counts), "span" (an inline span: a command word needs an
 * argument, so the word `rm` in a sentence is a name) or "prose" (see proseRuns). A prompt and a shebang count in a block and a span.
 */
function lineRuns(line, mode) {
  const t = String(line);
  if (proseRuns(t)) return true;
  if (mode === "prose") return false;
  if (/^\s*(?:\$\s+\S|#!)/.test(t)) return true;
  const segs = segmentsOf(t);
  const chained = segs.filter((x) => x.trim()).length > 1;
  for (const seg of segs) {
    const c = commandOf(seg, { chained });
    if (c && (mode === "block" || c.args > 0)) return true;
  }
  return false;
}

const decodeHtml = (t) => t.replace(/<[^>]*>/g, "").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&amp;/gi, "&").replace(/&#0*(\d{1,5});/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]{1,4});/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** The text inside <pre>, <code>, <kbd>, <script> and <style> elements (one with no closing tag reads to the end), tags removed and entities decoded. */
function htmlBlocks(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(/<(pre|code|kbd|script|style)\b[^>]*>([\s\S]{0,6000}?)(?:<\/\1\s*>|$)/gi)) out.push({ tag: m[1].toLowerCase(), body: decodeHtml(m[2]) });
  return out;
}

/** NFKC, format characters out, backslash continuations joined: the text as a shell and a reader would take it. */
export function normalizeText(text) {
  return String(text ?? "").normalize("NFKC").replace(/[\p{Cf}\u200b-\u200f\u2060\ufeff]/gu, "").replace(/\\\r?\n[ \t]*/g, " ");
}

/** The lines of prose to read: block-quote markers off, a table row read cell by cell. */
function proseLines(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:>\s?)+/, "");
    if (/^\s*\|/.test(line)) for (const cell of line.split(/(?<!\\)\|/)) out.push(cell.replace(/\\\|/g, "|"));
    else out.push(line);
  }
  return out;
}

/**
 * Does a text hold a common shell command form? See the top of this section for what is read and how. A fence tagged as a shell, or `!`, is shell
 * whatever it holds; so is the host's inline-shell form (`!` and a command).
 */
export function holdsShell(input) {
  const t = normalizeText(input);
  if (/!\s?`{1,2}[^`\n]+`{1,2}/.test(t)) return true;
  const fence = /(^|\n)[ \t]*(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:\n[ \t]*\2[`~]*[ \t]*(?=\n|$)|$)/g;
  for (const m of t.matchAll(fence)) {
    const info = m[3].trim();
    const tag = info.split(/[\s{]/)[0].replace(/^[.!]/, "");
    if (info.startsWith("!") || SHELL_TAGS.test(tag)) return true;
    if (m[4].split("\n").some((l) => lineRuns(l, "block"))) return true;
  }
  for (const { tag, body } of htmlBlocks(t)) {
    const mode = tag === "code" || tag === "kbd" ? "span" : "block";
    if (body.split("\n").some((l) => lineRuns(l, mode))) return true;
  }
  // (what is outside the fences) indented blocks, inline spans of any length, then every line as prose
  const outside = t.replace(fence, "\n");
  if (outside.split("\n").some((l) => /^(?: {4}|\t)/.test(l) && lineRuns(l, "block"))) return true;
  for (const m of outside.matchAll(/(`+)(?!`)([^`\n]+?)\1(?!`)/g)) if (lineRuns(m[2], "span")) return true;
  return proseLines(t).some((l) => lineRuns(l, "prose"));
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
