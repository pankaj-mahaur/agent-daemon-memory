// The catalog pack's registrations. The shared files read only these fields, so this pack edits this file and its own new files.
//   skills       catalog-guide (the one listed router) and catalog-find (typed only). The skill text holds no engine path
//   tools        none here: the catalog's MCP tools are off by default and listed only with `--packs catalog` or the user's
//                sealed `catalog.serve=on` (mcp/catalog-tools.mjs), so the default tool list stays as it was
//   everything else: none. It has no hook step, no session line and no brief block
// This file imports nothing: the registry is read by the MCP server's tool list, the installers and the prompt hook.

export const steps = [];
export const typedHandlers = [];
export const typed = [];
export const tools = [];
export const kinds = [];
export const briefBlocks = [];
export const sessionLines = [];
export const skills = [
  { name: "catalog-guide", dir: "skills/catalog/catalog-guide", router: true },
  { name: "catalog-find", dir: "skills/catalog/catalog-find", router: false },
];
export const stores = [];
