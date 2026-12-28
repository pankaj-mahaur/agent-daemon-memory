// Python code that only edits files named by plain string literals: the text it writes may be built any way.
// An allowlist, not a search for bad names: every call, attribute, import and character outside a string has to be
// known, and every path has to be a literal. Anything else → null, and the caller keeps its verdict.

const MAX = 20_000;
const MAX_NAMES = 16;
const MAX_DEPTH = 20;
const TOKENS = /#[^\n]*|([A-Za-z]{0,2})("""|'''|"|')((?:\\[\s\S]|(?!\2)[^\\])*)\2/g;
// An f-string whose braces hold names only (no call, no index, no nested string).
const PLAIN_FSTRING = /^(?:[^{}]|\{\{|\}\}|\{[\w.]+(?:[:!][\w<>^.,]*)?\})*$/;
const PLAIN_PATH = /^[^\\$%{}+*?[\]\n]+$/;
const OUTSIDE = /^[\w\s.,:;=()[\]{}+*<>!%-]*$/;
const IMPORTS = /(^|[;\n])[ \t]*(?:from[ \t]+pathlib[ \t]+import[ \t]+Path|import[ \t]+(?:pathlib|json|re)(?:[ \t]*,[ \t]*(?:pathlib|json|re))*)[ \t]*(?=[;\n]|$)/g;
const BANNED = /\b(?:import|from|exec|eval|compile|getattr|setattr|delattr|globals|locals|vars|breakpoint|class|def|lambda|del|global|nonlocal|async|await|\w*__\w*)\b|:=|[(,]\s*\*/;
const FUNCTIONS = "Path|open|print|len|str|int|range|sorted|enumerate|zip|list|dict|set";
const FUNCTION = new RegExp(`^(?:${FUNCTIONS})$`);
// (One of these as a value or a target could be rebound to something else.)
const FUNCTION_AS_VALUE = new RegExp(`(?<![\\w.])(?:${FUNCTIONS})\\b(?!\\s*\\()`);
const KEYWORD = /^(?:in|if|elif|else|and|or|not|is|for|while|with|as|assert|try|except|finally|raise|pass|break|continue|True|False|None)$/;
// Python's other builtins: never as a value (`key=help` imports a module by its name), even when the code binds the name somewhere.
const BUILTIN = /^(?:abs|aiter|all|anext|any|apply|ascii|basestring|bin|bool|buffer|bytearray|bytes|callable|chr|classmethod|cmp|coerce|complex|copyright|credits|dir|divmod|execfile|exit|file|filter|float|format|frozenset|hasattr|hash|help|hex|id|input|intern|isinstance|issubclass|iter|license|long|map|max|memoryview|min|next|object|oct|ord|pow|property|quit|raw_input|reduce|reload|repr|reversed|round|slice|staticmethod|sum|super|tuple|type|unichr|unicode|xrange)$/;
// Encodings that load no module from the current folder.
const CODEC = /^(?:utf-?8(?:-sig)?|ascii|latin-?1)$/i;
// A file Python may import (a traceback, a codec load modules late, from the current folder first), or one through /proc.
const UNSAFE_FILE = /\.(?:py[cdw]?|pth|so)(?!\w)|(?:^|\/)proc(?:\/|$)/i;
const BEFORE_GROUP = /^(?:in|if|elif|else|and|or|not|is|for|while|with|assert)$/;
const METHOD = /^(?:Path|read_text|read_bytes|write_text|write_bytes|read|readlines|write|writelines|close|exists|is_file|split|rsplit|splitlines|partition|strip|lstrip|rstrip|join|replace|format|encode|decode|startswith|endswith|find|rfind|index|count|lower|upper|title|append|extend|insert|sort|reverse|items|keys|values|get|loads|dumps|load|dump|sub|search|match|findall|group)$/;

/** The arguments of the call whose list starts at `at` (a trailing comma adds none), or null when it is nested deeply or never closes. */
function argumentsAt(t, at) {
  const out = [];
  let depth = 0;
  let from = at;
  for (let k = at; k < t.length; k++) {
    if ("([{".includes(t[k])) {
      if (++depth > MAX_DEPTH) return null;
    } else if (")]}".includes(t[k]) && depth-- === 0) {
      if (t.slice(from, k).trim()) out.push(t.slice(from, k));
      return out;
    } else if (t[k] === "," && depth === 0) {
      out.push(t.slice(from, k));
      from = k + 1;
    }
  }
  return null;
}

/** Is every name outside a string a keyword, a known function, a module's `json.`, or one the code binds? */
function namesKnown(t) {
  const bound = new Set();
  const bind = (text) => (text.match(/[A-Za-z_]\w*/g) ?? []).forEach((n) => bound.add(n));
  for (const m of t.matchAll(/\b(?:for\b([\w \t,()]{1,200}?)\bin\b|as[ \t]+(\w+))/g)) bind(m[1] ?? m[2]);
  for (const statement of t.split(/[;\n]/)) {
    const m = /^([\w \t,()]*)=(?!=)/.exec(statement);
    if (m) bind(m[1]);
  }
  for (const m of t.matchAll(/(?<!\.\s*)(?<!\w)([A-Za-z_]\w*)(?:[ \t]*(=(?!=)|\.))?/g)) {
    const [, name, next] = m;
    if (next === "=" || KEYWORD.test(name) || FUNCTION.test(name)) continue;
    if (/^(?:json|re|pathlib)$/.test(name) ? next !== "." : BUILTIN.test(name) || !bound.has(name)) return false;
  }
  return true;
}

/** Does every call that takes an encoding name a plain one, as a literal? */
function encodingsPlain(t, strings) {
  const plain = (arg) => CODEC.test(strings[/^\s*'(\d+)'\s*$/.exec(arg)?.[1]] ?? "");
  const keyword = /^\s*[A-Za-z_]\w*\s*=(?!=)/;
  for (const m of t.matchAll(/(?<!\w)(open|str|read_text|write_text|encode|decode)\s*\(/g)) {
    const args = argumentsAt(t, m.index + m[0].length);
    if (!args) return false;
    // The first positions that hold no encoding: a path and a mode, a text.
    const free = { open: 2, str: 1, write_text: 1 }[m[1]] ?? 0;
    const given = args.slice(free);
    if (given.some((a, i) => !keyword.test(a) && !(free === 0 && i === 0 && plain(a)))) return false;
  }
  for (const m of t.matchAll(/(?<!\w)encoding\s*=(?!=)/g)) if (!plain(/^[^,)\n;]*/.exec(t.slice(m.index + m[0].length))[0])) return false;
  return true;
}

/** The number of the literal a name stands for: bound once, to a literal, and used for nothing but opening the file. Else undefined. */
function boundTo(t, name) {
  const uses = t.match(new RegExp(`\\b${name}\\b`, "g")).length;
  const opens = t.match(new RegExp(`\\b(?:open|Path)\\s*\\(\\s*${name}\\s*[,)]`, "g")).length;
  if (uses !== opens + 1) return undefined;
  return new RegExp(`(?:^|[;\\n])[ \\t]*${name}[ \\t]*=[ \\t]*'(\\d+)'[ \\t]*(?=[;\\n]|$)`).exec(t)?.[1];
}

/** The literal paths Python code opens, when it can touch no other file; else null. */
export function pythonLiteralFiles(code) {
  if (code.length > MAX || code.includes("\r")) return null;
  let known = true;
  const strings = [];
  // Each string becomes its number in quotes, each comment a blank.
  let t = code.replace(TOKENS, (all, prefix, quote, body, at) => {
    if (quote === undefined) {
      if (/coding[:=]/.test(all)) known = false; // (a source encoding changes what the bytes mean)
      return " ";
    }
    if (!/^(?:[rbuf]|br|rb|fr|rf)?$/i.test(prefix) || /\w/.test(code[at - 1] ?? "")) known = false; // (Python 2's `exec"…"`)
    if (quote.length === 1 && body.replace(/\\[\s\S]/g, "").includes("\n")) known = false;
    if (/f/i.test(prefix) && !PLAIN_FSTRING.test(body)) known = false;
    strings.push(!prefix && PLAIN_PATH.test(body) ? body : null);
    return `'${strings.length - 1}'`;
  });
  // A module is imported before any file is written: the code can't write what it then imports.
  if (!known || /\b(?:open|Path)\s*\([\s\S]*\bimport\b/.test(t)) return null;
  t = t.replace(IMPORTS, "$1");
  if (!OUTSIDE.test(t.replace(/'\d+'/g, "0")) || BANNED.test(t) || FUNCTION_AS_VALUE.test(t)) return null;
  for (const m of t.matchAll(/\.\s*([A-Za-z_]\w*)(\s*\()?/g)) {
    if (!m[2] || !METHOD.test(m[1])) return null;
    if (m[1] === "replace" && !(argumentsAt(t, m.index + m[0].length)?.length >= 2)) return null;
  }
  for (const m of t.matchAll(/(\.\s*)?((?<!\w)\w+|['\])}])\s*\(/g)) if (!m[1] && !FUNCTION.test(m[2]) && !BEFORE_GROUP.test(m[2])) return null;
  if (!namesKnown(t) || !encodingsPlain(t, strings)) return null;
  const files = [];
  const names = new Map();
  for (const m of t.matchAll(/\b(open|Path)\s*\(\s*(?:'(\d+)'|([A-Za-z_]\w*))?\s*(.)?/g)) {
    if (m[4] !== ")" && !(m[4] === "," && m[1] === "open")) return null;
    if (m[3] && !names.has(m[3])) {
      if (names.size === MAX_NAMES) return null;
      names.set(m[3], boundTo(t, m[3]));
    }
    const k = m[3] ? names.get(m[3]) : m[2];
    if (k === undefined || strings[k] === null || UNSAFE_FILE.test(strings[k])) return null;
    files.push(strings[k]);
  }
  return files.length ? files : null;
}
