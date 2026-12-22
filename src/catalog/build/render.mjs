// The installed form of a skill, workflow or preset. Pure.
import { commandForm, frontMatterExtras, skillPolicyFiles } from "../runtime/hosts.mjs";
import { resolveTokens } from "../runtime/links.mjs";

export { findTokens, resolveTokens } from "../runtime/links.mjs";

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

/** Everything a skill folder holds for a host: SKILL.md and the host's own policy file, if it needs one. */
export const renderSkillFiles = (item, options) => [{ path: "SKILL.md", text: renderSkillMd(item, options) }, ...skillPolicyFiles(options.host, item.meta)];
