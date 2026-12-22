// The installed form of a skill, workflow or preset, and the link tokens in item text. Pure.
import { commandForm, frontMatterExtras } from "../runtime/hosts.mjs";

const TOKEN = /<<(item|shipped):([a-z0-9-]+)>>/g;

/** Runs `onText` over each line that is not inside a code fence; fenced lines are left alone. */
function outsideFences(text, onText) {
  let fence = null;
  return String(text).split("\n").map((line) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = null;
      return line;
    }
    if (mark) {
      fence = mark;
      return line;
    }
    return onText(line);
  }).join("\n");
}

/** The link tokens of an item's text, as [{ kind: "item" | "shipped", name }]. */
export function findTokens(text) {
  const out = [];
  outsideFences(text, (line) => {
    for (const [, kind, name] of line.matchAll(TOKEN)) out.push({ kind, name });
    return line;
  });
  return out;
}

/** `resolve.item(id)` and `resolve.shipped(name)` give the text for a token; no text is an error. */
export function resolveTokens(text, resolve) {
  return outsideFences(text, (line) => line.replace(TOKEN, (token, kind, name) => {
    const to = resolve[kind]?.(name);
    if (!to) throw new Error(`${token} does not resolve`);
    return to;
  }));
}

/**
 * The SKILL.md a host gets: the same bytes everywhere except the host's own front-matter lines.
 * `version` and the `catalog-` metadata lines are what skill evolution and update read back.
 */
export function renderSkillMd(item, { host, sha, refForItem = (id) => `catalog_get ${id}`, refForShipped = (name) => commandForm(host, name) }) {
  const { meta, front } = item;
  const head = [
    "---",
    `name: ${meta.id}`,
    `description: ${JSON.stringify(meta.description)}`,
    ...(front["argument-hint"] ? [`argument-hint: ${JSON.stringify(front["argument-hint"])}`] : []),
    `license: ${meta.provenance.license}`,
    `version: ${meta.version}`,
    "metadata:",
    `  catalog-id: ${JSON.stringify(meta.id)}`,
    `  catalog-version: ${JSON.stringify(String(meta.version))}`,
    `  catalog-sha: ${JSON.stringify(sha.slice(0, 12))}`,
    ...frontMatterExtras(host, meta),
    "---",
    "",
  ].join("\n");
  const body = resolveTokens(item.body.replace(/^\n+/, ""), { item: refForItem, shipped: refForShipped });
  // The same tidying as the pack renderer, so a migrated item keeps its body byte for byte.
  return (head + body).replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
}
