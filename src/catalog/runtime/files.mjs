// The bytes an install writes for one item: a skill folder, an agent file, a template, a lesson or a
// reference beside its parent, or a learnings file that waits for review. Pure.
import { renderSkillFiles } from "./render.mjs";
import { agentFile, commandForm } from "./hosts.mjs";
import { bodyOf, normalise } from "./item.mjs";
import { outboxText } from "./learnings.mjs";
import { resolveTokens } from "./links.mjs";

/** The `key: value` lines on top of an item.md. */
export function frontOf(itemMd) {
  const head = /^---\n([\s\S]*?)\n---\n/.exec(normalise(itemMd))?.[1] ?? "";
  const front = {};
  for (const line of head.split("\n")) {
    const m = /^([a-z][a-z-]*):\s*(.*)$/.exec(line);
    if (!m) continue;
    try {
      front[m[1]] = m[2].startsWith('"') ? JSON.parse(m[2]) : m[2];
    } catch {
      front[m[1]] = m[2];
    }
  }
  return front;
}

/** A set of role cards is data the reader picks from, not an agent a host can run. */
export const isRoleCards = (record) => record.meta.kind === "agent" && /^## Card /m.test(normalise(record.body));

/** Where a copy came from, for `catalog verify`; a SKILL.md says it in its metadata lines. */
const stamp = (id, version, sha) => `<!-- catalog: ${id} v${version} ${sha} -->`;

const tidy = (text) => `${text.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "")}\n`;

/**
 * -> [{ path, text }], paths relative to the folder the install starts in.
 * `form`: "skill" (a folder), "agent", "template", "attached" (into `parent`), "outbox" (under `key`).
 */
export function renderInstall({ row, record }, { form, host, as = row.id, listed = false, parent = null, key = null, refForItem = (id) => `catalog_get ${id}` }) {
  const { meta } = record;
  const front = frontOf(record.body);
  const body = bodyOf(record.body);
  const resolve = (text) => resolveTokens(text, { item: refForItem, shipped: (name) => commandForm(host, name) });
  const mark = stamp(row.id, row.version, row.sha);
  const marked = (text) => `${tidy(resolve(normalise(text)))}\n${mark}\n`;
  const name = parent ? `${parent}/references/${as}.md` : null;

  if (form === "outbox") return [{ path: `memory/catalog-outbox/${key}/${row.id}.learnings.json`, text: outboxText(resolve(body)) }];
  if (form === "attached") return [{ path: name, text: marked(body) }];
  if (form === "template") return [{ path: `docs/templates/${row.id}.md`, text: marked(body) }];
  if (form === "agent") {
    const description = meta.description ?? meta.summary;
    const tools = front.tools ? String(front.tools) : null;
    return [agentFile(host, { as, description, tools, model: front.model, body: tidy(resolve(body)), stamp: mark, comment: `catalog: ${row.id} v${row.version} ${row.sha}` })];
  }

  const skill = { meta: { ...meta, description: meta.description ?? meta.summary, delivery: listed ? "listed" : "typed" }, front, body };
  const files = renderSkillFiles(skill, { host, sha: row.sha, as, refForItem, refForShipped: (n) => commandForm(host, n) });
  for (const [ref, text] of Object.entries(record.refs ?? {})) files.push({ path: `references/${ref}.md`, text: marked(text) });
  return files.map((f) => ({ path: `${as}/${f.path}`, text: f.text }));
}
