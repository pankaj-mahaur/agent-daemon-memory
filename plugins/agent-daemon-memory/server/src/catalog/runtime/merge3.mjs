// A line-based three-way merge for updating an installed item the user also edited. It merges only
// what cannot be misread: a conflict returns no text, so no markers ever reach the user's file.
import { diffLines } from "../../text-diff.mjs";

export const MERGE_MAX_LINES = 3000;

const BOM = "\u{FEFF}";
const lineCount = (text) => String(text).split("\n").length - (String(text).endsWith("\n") ? 1 : 0);
/** As the diff sees a text: no BOM, one kind of line ending. */
const plain = (text) => String(text).replace(/^\u{FEFF}/u, "").replace(/\r\n/g, "\n");

/** The changes from `base` to `other`: { start, end } in base lines (end exclusive) and the lines put there. Null: not aligned. */
function hunks(base, other) {
  const ops = diffLines(base, other);
  if (ops.coarse) return null;
  const out = [];
  let at = 0;
  let open = null;
  for (const { op, line, noEol } of ops) {
    if (op === " ") {
      at++;
      open = null;
      continue;
    }
    if (!open) out.push((open = { start: at, end: at, lines: [] }));
    if (op === "-") open.end = ++at;
    else open.lines.push(noEol ? line : `${line}\n`);
  }
  return out;
}

/**
 * A deletion or insertion inside a run of equal lines can sit anywhere in it, and two diffs may put
 * one change in two places. -> where it can sit (lo..hi, base lines) and its topmost form (`id`).
 */
function span(base, { start, end, lines }) {
  if (end > start && lines.length) return { lo: start, hi: end, id: `${start} ${end} ${lines.join("")}` };
  let [lo, hi] = [start, end];
  const put = [...lines];
  if (!put.length) {
    while (lo > 0 && base[lo - 1] === base[lo + end - start - 1]) lo--;
    while (hi < base.length && base[hi - (end - start)] === base[hi]) hi++;
    return { lo, hi, id: `${lo} -${end - start}` };
  }
  const top = [...lines];
  while (lo > 0 && base[lo - 1] === top.at(-1)) {
    top.unshift(top.pop());
    lo--;
  }
  while (hi < base.length && base[hi] === put[0]) {
    put.push(put.shift());
    hi++;
  }
  return { lo, hi, id: `${lo} +${top.join("")}` };
}

const same = (a, b) => a.id === b.id;
// Touching counts, as in git: two edits side by side may depend on each other. So does one that could sit where the other is.
const touches = (a, b) => (a.start <= b.end && b.start <= a.end) || (a.lo < b.hi && b.lo < a.hi);

/**
 * → { ok: true, text } in the line endings and BOM of `mine`, or { ok: false, reason } with reason
 * "overlap" | "too-different" | "too-long".
 */
export function merge3(base, mine, theirs) {
  const [b, m, t] = [base, mine, theirs].map(plain);
  const crlf = String(mine).includes("\r\n") || (mine === "" && String(theirs).includes("\r\n"));
  const dressed = (text) => (String(mine).startsWith(BOM) ? BOM : "") + (crlf ? text.replace(/\n/g, "\r\n") : text);
  // One side only: nothing to combine, so no cap applies.
  if (m === t || t === b) return { ok: true, text: String(mine) };
  if (m === b) return { ok: true, text: dressed(t) };
  if ([b, m, t].some((x) => lineCount(x) > MERGE_MAX_LINES)) return { ok: false, reason: "too-long" };
  const lines = b === "" ? [] : b.split(/(?<=\n)/);
  const spanned = (list) => list?.map((h) => ({ ...h, ...span(lines, h) }));
  const ours = spanned(hunks(b, m));
  const other = spanned(hunks(b, t));
  if (!ours || !other) return { ok: false, reason: "too-different" };
  // A change made on both sides is taken once: one hunk for one hunk, else how often it was made is a guess.
  const once = (x, list) => list.filter((y) => same(x, y)).length <= 1;
  if (ours.some((x) => other.some((y) => (same(x, y) ? !once(x, other) || !once(y, ours) : touches(x, y))))) return { ok: false, reason: "overlap" };

  const all = [...ours, ...other.filter((y) => !ours.some((x) => same(x, y)))].sort((x, y) => x.start - y.start || x.end - y.end);
  const out = [];
  let at = 0;
  for (const h of all) {
    out.push(...lines.slice(at, h.start), ...h.lines);
    at = h.end;
  }
  out.push(...lines.slice(at));
  // A line that had no newline may no longer be the last one.
  return { ok: true, text: dressed(out.map((l, i) => (i < out.length - 1 && !l.endsWith("\n") ? `${l}\n` : l)).join("")) };
}
