// The five packs, in the order the plan lists them. The only place that imports them: shared code asks
// the registry for a field and never names a pack.
import * as plan from "./plan/index.mjs";
import * as handoff from "./handoff/index.mjs";
import * as map from "./map/index.mjs";
import * as evolve from "./evolve/index.mjs";
import * as catalog from "./catalog/index.mjs";

export const PACKS = Object.freeze([
  Object.freeze({ name: "plan", ...plan }),
  Object.freeze({ name: "handoff", ...handoff }),
  Object.freeze({ name: "map", ...map }),
  Object.freeze({ name: "evolve", ...evolve }),
  Object.freeze({ name: "catalog", ...catalog }),
]);

export const PACK_FIELDS = Object.freeze(["steps", "typedHandlers", "typed", "tools", "kinds", "briefBlocks", "sessionLines", "skills", "stores"]);

/** One field across every pack, flattened, each item tagged with its pack: [{pack, item}]. */
export function fromPacks(field) {
  if (!PACK_FIELDS.includes(field)) throw new Error(`packs registry: unknown field ${field}`);
  return PACKS.flatMap((p) => (Array.isArray(p[field]) ? p[field] : []).map((item) => ({ pack: p.name, item })));
}

/** A function a pack offers by name (the catalog's draftOverlap and templateOf), each pack's in order. */
export const hooksOf = (name) => PACKS.flatMap((p) => (typeof p[name] === "function" ? [p[name]] : []));
