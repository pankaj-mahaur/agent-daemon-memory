// The map pack's registrations (plugin-packs-2 plan, 3.2 and 4.3). The shared files read only these fields, so this pack edits this file and
// its own new files.
//   steps, typedHandlers   none: the map has no hook step (its drift check runs in the wrap-up brief and `packs map check`). `map accept` and `map adopt` are the
//                          user's own terminal (src/packs/cli/map.mjs), not a typed handler: nothing in a prompt can accept a map
//   typed                  the typed `map` command (verbs: init, check, accept, adopt)
//   tools                  [{ def, call }]: map_get (read-only) and its handler (loaded when called)
//   kinds                  one augment row on wrap-up's doc-new and doc-update: for docs/architecture.md it lints what the doc would become
//                          (an unresolved anchor refuses the proposal) and, after the user's own apply, seals the applied version and rebuilds
//                          the index (augment.mjs). Loaded on first use: wrap-up needs `resolve` synchronously, so it is required, not imported
//   briefBlocks            the wrap-up brief's map block: the stale sections and what changed under their anchors (block.mjs, drift.mjs), at most 1,500 chars
//   sessionLines           the map line at session start (slot "map"); it says "may be stale" when drift finds a stale section
//   skills                 map-write (typed only; the map has no model-invocable router)
//   stores                 the map's record folder is in packs/store.mjs RECORD_STORES (and so in the privacy lists)
// This file imports pure modules only: the registry is read by the MCP server's tool list, the installers and the prompt hook.

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { MAP_GET } from "./tool-defs.mjs";
import { MAP_COMMAND } from "./typed.mjs";

// (require of an ES module: the augment and what it loads (lint, git, the wrap-up helpers: about 30 ms) cost nothing until a doc proposal is
// checked. The `new URL("./x.mjs", import.meta.url)` shape is how the package build finds a file that is not imported, and ships it.)
const augment = () => createRequire(import.meta.url)(fileURLToPath(new URL("./augment.mjs", import.meta.url)));

export const steps = [];
export const typedHandlers = [];
export const typed = [MAP_COMMAND];
export const tools = [{ def: MAP_GET, call: (args, ctx) => import("./tools.mjs").then((m) => m.mapGetTool(args, ctx)) }];
export const kinds = [{ augment: ["doc-new", "doc-update"], resolve: (ctx, r) => augment().resolveCheck(ctx, r), afterApply: (ctx, r) => augment().afterApply(ctx, r) }];
export const briefBlocks = [{ name: "map", title: "project map: stale sections", max: 1500, run: (ctx) => import("./block.mjs").then((m) => m.mapBlock(ctx)) }];
export const sessionLines = [{ slot: "map", has: (ctx) => import("./line.mjs").then((m) => m.mapMayHaveLine(ctx)), run: (ctx) => import("./line.mjs").then((m) => m.mapSessionLine(ctx)) }];
export const skills = [{ name: "map-write", dir: "skills/map/map-write", router: false }];
export const stores = [];
