// The catalog pack's registrations. The shared files read only these fields, so this pack edits this file and its own new files.
//   skills       catalog-guide (the one listed router), catalog-find and catalog-install (both typed only). The skill
//                text holds no engine path
//   kinds        kinds.mjs: wrap-up's catalog-adopt and one post-apply row; draftOverlap and templateOf are what
//                wrap-up asks of the catalog through the registry
//   tools        none here: the catalog's MCP tools are listed only with `--packs catalog` (the Claude Code plugin's entry has it)
//                or the user's sealed `catalog.serve=on` (mcp/catalog-tools.mjs), so the default tool list stays as it was
//   briefBlocks  catalog-drift: installed items behind this catalog or waiting for a merge. Small on purpose, so
//                it still fits beside the map's and skill evolution's blocks when those are full
//   everything else: none. It has no hook step and no session line
// This file loads no catalog code: the registry is read by the MCP server's tool list, the installers and the prompt hook.

import { kinds as catalogKinds } from "./kinds.mjs";

export { draftOverlap, templateOf } from "./kinds.mjs";

export const steps = [];
export const typedHandlers = [];
export const typed = [];
export const tools = [];
export const kinds = [...catalogKinds];
export const briefBlocks = [{ name: "catalog-drift", title: "Catalog drift", max: 400, run: (ctx) => import("../../catalog/runtime/drift.mjs").then((m) => m.driftBlock(ctx)) }];
export const sessionLines = [];
export const skills = [
  { name: "catalog-guide", dir: "skills/catalog/catalog-guide", router: true },
  { name: "catalog-find", dir: "skills/catalog/catalog-find", router: false },
  { name: "catalog-install", dir: "skills/catalog/catalog-install", router: false },
];
export const stores = [];
