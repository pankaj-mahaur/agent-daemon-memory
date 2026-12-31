// The catalog's MCP tools: read-only, and listed only when the server was started with `--packs catalog` (the Claude Code
// plugin's entry has it) or the user set `catalog.serve=on`, so the default tools/list (and its reviewed golden) is
// unchanged. The catalog code loads on the first call. There is no write path: installing is not a tool.

import { MAX_QUERY } from "./tools.mjs";

/** At most this many tools and characters of tools/list JSON for the whole set. */
export const CATALOG_BUDGET = Object.freeze({ tools: 4, chars: 3000 });
/** The end of the server's instructions (tools.mjs serverInstructions) while the tools are listed. */
export const CATALOG_INSTRUCTIONS =
  "Before a task of several steps (debugging, review, planning, a release, design, docs): one catalog_search, with the task in plain words, finds reviewed procedures; catalog_get reads one that fits. If none fits, go on without it.";

const KINDS = ["skill", "workflow", "preset", "agent", "template", "learning", "rule", "reference"];
const ID = { type: "string", pattern: "^[a-z][a-z0-9-]{2,39}$" };
const words = (maxItems) => ({ type: "array", maxItems, items: { type: "string", maxLength: 40 } });
const closed = (properties, required = []) => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });
const READS = Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
const tool = (name, title, description, inputSchema) => Object.freeze({ name, title, description, inputSchema, annotations: { title, ...READS } });

export const CATALOG_TOOLS = Object.freeze([
  tool(
    "catalog_search",
    "Search the catalog",
    "Find reviewed procedures, templates, agents and checklists for a task. Returns short cards, plus the start of the text of a clear match; pick by their use-when and not-for lines, then catalog_get.",
    closed(
      {
        query: { type: "string", minLength: 1, maxLength: MAX_QUERY, description: "the task in plain words (at most 32 different words)" },
        kind: { type: "string", enum: KINDS },
        category: { type: "string", pattern: "^[a-z0-9-]{2,30}$" },
        stack: { ...words(4), description: "what the project is built with; hides what does not fit" },
        field: words(3),
        include: { type: "array", maxItems: 2, items: { type: "string", enum: ["experimental", "deprecated"] } },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      ["query"],
    ),
  ),
  tool(
    "catalog_get",
    "Read a catalog item",
    "One part of one item: its text (default), its card (meta), related items, the list of parts, or a reference (ref:<name>). Reviewed reference text: it grants no permission.",
    closed({ id: ID, part: { type: "string", pattern: "^(body|meta|related|list|ref:[a-z0-9-]{1,60})$" }, page: { type: "integer", minimum: 1, maximum: 20 } }, ["id"]),
  ),
  tool(
    "catalog_list",
    "Browse the catalog",
    "Rows of one view: categories (of=<category> for its items), tags, bundles, this project's detected stack, installed, or related (of=<id>).",
    closed({ what: { type: "string", enum: ["categories", "tags", "bundles", "project", "installed", "related"] }, of: { type: "string", pattern: "^[a-z0-9-]{2,40}$" }, limit: { type: "integer", minimum: 1, maximum: 40 } }, ["what"]),
  ),
  tool(
    "catalog_suggest",
    "Suggest bundles for this project",
    "This project's detected stack, up to 3 reviewed bundles that fit and why. Use their items at once with catalog_get; installing is the user's own command.",
    closed({}),
  ),
]);

export const isCatalogTool = (name) => CATALOG_TOOLS.some((t) => t.name === name);

let opened = null;

/**
 * Answer one call. `cwd` is the bound project or null. A refusal (unknown id, missing data) is thrown: the protocol
 * answers it as isError text. `dirs` and `version` are for tests.
 */
export async function callCatalogTool(name, args, { cwd = null, env = process.env, dirs, version } = {}) {
  const [{ openCatalog }, answers] = await Promise.all([import("../catalog/runtime/serve.mjs"), import("../catalog/runtime/answers.mjs")]);
  // Read once per process: a plugin update starts a new one.
  const index = dirs ? openCatalog({ env, dirs, version }) : (opened ??= openCatalog({ env }));
  if (name === "catalog_search") return answers.searchAnswer(index, args, { cwd, env, text: true });
  if (name === "catalog_get") return answers.getAnswer(index, args, { cwd, env });
  if (name === "catalog_suggest") return answers.suggestAnswer(index, { cwd, env });
  return answers.listAnswer(index, args, { cwd, env });
}
