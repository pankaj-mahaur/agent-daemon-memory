// Layout, file contents, ids and names: CK-01 to CK-13.
import { HOSTS } from "../runtime/hosts.mjs";
import { RESERVED, RESERVED_PREFIX } from "./reserved.mjs";
import { arr, obj, perItem, pick } from "./lint-common.mjs";

/** The one shipped id that equals a plugin skill folder; both exist on purpose. */
export const ALLOWED_RESERVED = Object.freeze(["wrap-up"]);
const HOST_WORDS = Object.keys(HOSTS).map((h) => h.split("-")[0]);
const EXTENSIONS = /\.(md|json|jsonl|txt|lock)$/;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const decode = (bytes) => {
  try {
    return utf8.decode(bytes);
  } catch {
    return null;
  }
};
/** Files a person writes: the generated ones and the licence texts keep whatever bytes they have. */
const authored = (name) => !name.startsWith("licenses/") && !name.startsWith("generated/");

const eachFile = (check) => (ctx) => {
  const hits = [];
  for (const [name, bytes] of ctx.files) check(name, bytes, (message) => hits.push([name, message]));
  return hits;
};

export const FILE_RULES = {
  "CK-01": (ctx) => [
    ...pick(ctx.tree.findings, "CK-01"),
    ...ctx.tree.items.flatMap((i) => i.extra.filter((n) => !n.startsWith("references/")).map((n) => [i.id, `${n} is not an allowed file of an item folder`])),
  ],
  "CK-02": (ctx) => ctx.tree.items.flatMap((i) => {
    const hits = i.extra.filter((n) => n.startsWith("references/")).map((n) => [i.id, `${n}: references are flat <name>.md files`]);
    const refs = Object.entries(i.refs);
    if (refs.length > 6) hits.push([i.id, `${refs.length} reference files (at most 6)`]);
    for (const [name, text] of refs) if (text.length > 12000) hits.push([i.id, `references/${name}.md is ${text.length} characters (at most 12000)`]);
    return hits;
  }),
  "CK-03": (ctx) => [
    ...pick(ctx.tree.findings, "CK-03"),
    ...ctx.tree.items.filter((i) => i.category === "catalog" || !Object.hasOwn(ctx.tree.taxonomy.categories, i.category)).map((i) => [i.id, `items/${i.category}/ is not a shipped category`]),
  ],
  "CK-04": eachFile((name, bytes, add) => {
    if (!authored(name) || !EXTENSIONS.test(name)) return;
    const text = decode(bytes);
    if (text === null) return add("not UTF-8");
    if (text.startsWith("\uFEFF")) add("a byte order mark");
    if (text.includes("\r")) add("CR line ends: use LF");
    if (!text.endsWith("\n") || text.endsWith("\n\n")) add("exactly one final newline is needed");
    if (/\n{4,}/.test(text)) add("more than 2 blank lines in a row");
    if (/[ \t]+$/m.test(text)) add("trailing space");
    if (name.endsWith(".md") && text.includes("\t")) add("a tab in Markdown");
  }),
  "CK-05": eachFile((name, bytes, add) => {
    if (!EXTENSIONS.test(name)) return add("only .md, .json, .jsonl, .txt and .lock files belong in the catalog");
    if (bytes.includes(0) || decode(bytes) === null) return add("a binary file");
    if (name.startsWith("items/") && decode(bytes).split("\n").some((l) => l.length > 2000)) add("a line over 2000 characters: minified text does not ship");
  }),
  "CK-06": (ctx) => {
    const hits = pick(ctx.treeHits, "CK-06");
    for (const i of ctx.tree.items) {
      const own = [...ctx.files].filter(([n]) => n.startsWith(`items/${i.category}/${i.id}/`));
      const meta = own.find(([n]) => n === `items/${i.category}/${i.id}/meta.json`)?.[1];
      if (meta && meta.toString("utf8").length > 6000) hits.push([i.id, "meta.json is over 6000 characters"]);
      if (own.length > 200) hits.push([i.id, `${own.length} files (at most 200)`]);
      const bytes = own.reduce((n, [, b]) => n + b.length, 0);
      if (bytes > 2 * 1024 * 1024) hits.push([i.id, `the folder is ${bytes} bytes (at most 2 MB)`]);
      if (arr(obj(obj(i.meta).tags).form).includes("dataset") && own.some(([, b]) => b.length > 200 * 1024)) hits.push([i.id, "a dataset file over 200 KB does not ship"]);
    }
    return hits;
  },
  "CK-10": (ctx) => pick([...ctx.shapeHits, ...ctx.treeHits], "CK-10"),
  "CK-11": perItem((item, add, ctx) => {
    const { id } = item;
    if (id.startsWith(RESERVED_PREFIX)) add(`${id}: ${RESERVED_PREFIX}* is the catalog's own`);
    const words = id.split("-").filter((w) => HOST_WORDS.includes(w));
    if (words.length) add(`${id}: a host name in an id (${words.join(", ")})`);
    if (ALLOWED_RESERVED.includes(id)) return;
    if (RESERVED.includes(id) || Object.hasOwn(ctx.tree.shippedNames.names, id)) add(`${id} is a reserved or shipped name`);
  }),
  "CK-12": perItem((item, add) => {
    if (/^(tpl|lrn|ref|pack)-|-(skill|workflow|copy|new|final|v\d+|old|tmp|draft|wip)$/.test(item.id)) add(`${item.id}: a type or rejected affix`);
  }),
  "CK-13": (ctx) => {
    const hits = pick(ctx.treeHits, "CK-13");
    const released = ctx.tree.released;
    for (const i of ctx.items) {
      if (Object.hasOwn(obj(ctx.tree.renames), i.id)) hits.push([i.id, `${i.id} is an old name in renames.json`]);
      else if (released && ctx.shippedIds.has(i.id) && !Object.hasOwn(obj(released.items), i.id)) hits.push([i.id, `${i.id} was released before and removed: a removed id is never reused`]);
    }
    return hits;
  },
};
