// The files a note names, and whether a touched file is one of them (file-notes.mjs, `memory_files`). Pure string work, linear in the text.

/** Between the words of a note: white space, quotes, dashes used as punctuation, and signs no path has. */
const CUT = /[\s"'`,;|=&<>\u2013\u2014\u201c\u201d\u2018\u2019]+/;
/** What makes a token something else than one file: a pattern, a variable, an address. */
const NO_FILE = /[*?$!#{}^%]|:\/\/|(?:^|\/)\.\.(?:\/|$)/;
const LAST = /^[\p{L}\p{N}_.@+~()[\]-]{1,120}\.[A-Za-z][A-Za-z0-9]{0,9}$/u;
const NO_EXTENSION = /^(?:\.env[A-Za-z0-9_.-]{0,40}|\.[a-z]{2,20}(?:rc|ignore)|Makefile|Dockerfile|Caddyfile|Procfile|Justfile)$/;
/** A name without a folder needs a known ending: notes are full of `path.join`, `e.g.` and `example.com`. */
const ENDINGS = new Set(
  ("js mjs cjs jsx ts mts cts tsx json jsonc json5 md mdx rst txt yml yaml toml ini cfg conf env properties xml csv tsv html htm css scss sass less vue svelte astro " +
    "py pyi ipynb rb php go rs java kt kts scala swift c h cc cpp hpp cs fs lua zig dart ex exs erl hs clj r jl pl sql prisma graphql gql proto tf tfvars hcl " +
    "sh bash zsh fish ps1 psm1 bat cmd gradle lock plist service svg png jpg jpeg webp gif ico pdf").split(" "),
);
const PRODUCT_JS = /^(?:node|next|vue|nuxt|express|three|d3|chart|p5|react|ember|backbone|discord|alpine|solid|electron|deno)\.js$/i;
/** Names every folder has: such a bare name means the file at the top of the project, nothing deeper. */
const COMMON = /^(?:index|main|mod|lib|app|types|utils?|config|test|setup|__init__|page|layout|route|readme|changelog|license|package|package-lock|tsconfig|makefile|dockerfile|skill|claude|agents)(?:\.|$)/i;
const MAX_TEXT = 20_000;
const MAX_NAME = 240;

const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);

/** A closing bracket that was never opened in the token (or the other way round) belongs to the sentence, not to the path. */
function bare(token) {
  let s = token;
  for (let i = 0; i < 6 && s; i++) {
    const last = s.at(-1);
    if (".:!".includes(last)) s = s.slice(0, -1);
    else if (last === ")" && (!s.includes("(") || s[0] === "(")) s = s.slice(0, -1);
    else if (last === "]" && (!s.includes("[") || s[0] === "[")) s = s.slice(0, -1);
    else if ((s[0] === "(" && !s.includes(")")) || (s[0] === "[" && !s.includes("]"))) s = s.slice(1);
    else break;
  }
  return s;
}

/** The files a text names, as written there with forward slashes, each once. */
export function filesNamed(text, { max = 200 } = {}) {
  const out = new Set();
  for (const token of String(text ?? "").slice(0, MAX_TEXT).split(CUT)) {
    if (!token || token.length > MAX_NAME || NO_FILE.test(token)) continue;
    // `src/a.mjs:12`, `:12:3`, `:12-40`: the place in the file.
    const name = bare(bare(token).replace(/:\d{1,7}(?:[:-]\d{1,7})?$/, "")).replaceAll("\\", "/").replace(/^(?:\.\/)+/, "").replace(/\/{2,}/g, "/");
    const last = baseOf(name);
    if (!last) continue;
    const known = name.includes("/") || (ENDINGS.has(last.slice(last.lastIndexOf(".") + 1).toLowerCase()) && !PRODUCT_JS.test(last));
    if (!NO_EXTENSION.test(last) && !(known && LAST.test(last))) continue;
    out.add(name);
    if (out.size >= max) break;
  }
  return [...out];
}

/**
 * Is the touched file (its path from the top of the project) the one a note names? A note may leave out the first folders (`src/a.mjs` for
 * `packages/x/src/a.mjs`) or give only the file's name; a name every folder has then means the one at the top.
 */
export function sameFile(touched, named, { ignoreCase = false } = {}) {
  const [t, n] = ignoreCase ? [touched.toLowerCase(), named.toLowerCase()] : [touched, named];
  if (t === n || (n.startsWith("/") && t === n.slice(1))) return true;
  if (!t.endsWith(`/${n}`)) return false;
  return n.includes("/") || !COMMON.test(n);
}

/** Does the named file lie in the folder `dir` (its path from the top of the project)? */
export const inFolder = (dir, named) => Boolean(dir) && named.startsWith(`${dir}/`);
