// The packs' blocks in the wrap-up brief (packs-2 plan 3.2): a pack's index.mjs `briefBlocks` rows, each `{ name, title?, max, run(ctx) }`
// where run answers `{ title, text }` or null. The brief builder (wrapup/brief.mjs) asks for them once, before it builds, and puts each in
// its own section of the data the model reads, clipped to the row's `max`. A block is DATA like the rest of the brief; the brief's
// scrub covers it whole. A block that throws, is slow, or answers anything else adds nothing: the brief never waits on a pack.

import { fromPacks } from "./registry.mjs";

/** The most a block may take of the brief, whatever its row says. */
export const BLOCK_HARD_MAX = 3000;
/** All the blocks together take at most this much of the brief: a block that would pass it is left out. */
export const BLOCKS_TOTAL_MAX = 4000;
/** A block that takes longer than this adds nothing. */
export const BLOCK_TIMEOUT_MS = 4000;

/**
 * @param {{ cwd: string, session?: object|string|null, env?: object, now?: number }} ctx
 * @param {{ pack: string, item: object }[]} [rows]   test seam; default: the registry's
 * @returns {Promise<{ pack: string, name: string, title: string, text: string }[]>}
 */
export async function collectBriefBlocks(ctx, rows = fromPacks("briefBlocks")) {
  const out = [];
  let used = 0;
  for (const entry of Array.isArray(rows) ? rows : []) {
    const { pack, item } = entry ?? {};
    if (!item || typeof item.run !== "function") continue;
    let timer;
    try {
      const r = await Promise.race([item.run(ctx), new Promise((resolve) => (timer = setTimeout(() => resolve(null), BLOCK_TIMEOUT_MS)))]);
      if (!r || typeof r.text !== "string" || !r.text.trim()) continue;
      const max = Math.min(Number.isInteger(item.max) && item.max > 0 ? item.max : BLOCK_HARD_MAX, BLOCK_HARD_MAX);
      const title = String(r.title ?? item.title ?? item.name ?? pack).replace(/[\r\n]+/g, " ").slice(0, 100);
      const text = r.text.length <= max ? r.text : `${r.text.slice(0, max - 20)}\n[cut: over the cap]`;
      if (used + text.length + title.length > BLOCKS_TOTAL_MAX) continue;
      used += text.length + title.length;
      out.push({ pack, name: String(item.name ?? pack), title, text });
    } catch {
      // a pack's block never breaks a brief
    } finally {
      clearTimeout(timer);
    }
  }
  return out;
}
