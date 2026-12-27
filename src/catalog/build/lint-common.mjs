// What the catalog rule modules share. A rule is (ctx) -> hits, and a hit is [id, message, severity, pair]:
// the runner adds the rule id, so one rule can be switched off and seen to stop reporting.
import { segments } from "../../flows/lint.mjs";

export const arr = (v) => (Array.isArray(v) ? v : []);
export const obj = (v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? v : {});
export const str = (v) => (typeof v === "string" ? v : "");

/** Every line of a Markdown text but the fence marks, as { n, text, kind: "front"|"prose"|"fence", info, seg }. */
export const linesOf = (md) => segments(md).flatMap((seg) => seg.lines.map((l) => ({ ...l, kind: seg.kind, info: seg.info, seg })));
export const fencesOf = (md) => segments(md).filter((s) => s.kind === "fence");
export const proseOf = (md) => linesOf(md).filter((l) => l.kind === "prose").map((l) => l.text).join("\n");

/** The sections that start with `marks` outside a fence: [{ title, lines: [text] }]. */
export function sectionsOf(md, marks = "##") {
  const out = [];
  for (const l of linesOf(md)) {
    if (l.kind === "front") continue;
    const head = l.kind === "prose" ? /^(#{1,6}) +(.+?)\s*$/.exec(l.text) : null;
    if (head?.[1] === marks) out.push({ title: head[2], lines: [] });
    // A lone # inside a section (a skeleton's heading) does not end it.
    else if (head && head[1].length > 1 && head[1].length < marks.length) out.push({ title: null, lines: [] });
    else out.at(-1)?.lines.push(l.text);
  }
  return out.filter((s) => s.title !== null);
}
export const section = (md, title, marks) => sectionsOf(md, marks).find((s) => s.title === title);

/** item.md and each reference of one item, as [file name, text]. */
export const textsOf = (item) => [["item.md", item.itemMd ?? ""], ...Object.entries(item.refs).map(([n, t]) => [`references/${n}.md`, t])];

/** Every string inside a value, as [path, text]. */
export function stringsOf(v, at = "", out = []) {
  if (typeof v === "string") out.push([at, v]);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) stringsOf(x, at ? `${at}.${k}` : k, out);
  return out;
}

/** The hits of one rule among findings the loader, the schema or the build already made. */
export const pick = (findings, rule) => findings.filter((f) => f.rule === rule).map((f) => [f.id, f.message]);

/** A rule body that runs once per item with a readable meta.json. */
export const perItem = (check) => (ctx) => {
  const hits = [];
  for (const item of ctx.items) check(item, (message, severity) => hits.push([item.id, message, severity]), ctx);
  return hits;
};
