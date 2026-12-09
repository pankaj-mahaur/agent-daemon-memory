// A settings file whose object holds the same key twice reads differently in different tools
// (JSON.parse and jsonc-parser keep the last; another reader may keep the first), so an edit
// made on what ad sees could change what the host sees. The installer refuses to edit such a
// file and says which key.

import { parseTree } from "jsonc-parser";

/** → { key, offset } for the first key an object holds twice (any depth), or null. Comments and trailing commas are allowed. */
export function findDuplicateKey(text) {
  const root = parseTree(String(text ?? "").replace(/^\u{FEFF}/u, ""), [], { allowTrailingComma: true, disallowComments: false });
  const walk = (node) => {
    if (!node?.children) return null;
    if (node.type === "object") {
      const seen = new Set();
      for (const prop of node.children) {
        const k = prop.children?.[0];
        if (!k) continue;
        if (seen.has(k.value)) return { key: String(k.value), offset: k.offset };
        seen.add(k.value);
      }
      for (const prop of node.children) {
        const hit = walk(prop.children?.[1]);
        if (hit) return hit;
      }
      return null;
    }
    for (const c of node.children) {
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  };
  return walk(root);
}

/** The refusal's sentence, or null when the file has no duplicate key. */
export function duplicateKeyError(text) {
  const d = findDuplicateKey(text);
  return d ? `it has the key ${JSON.stringify(d.key.slice(0, 60))} twice (at offset ${d.offset}); tools read that differently, so ad won't edit it: remove the extra one and run this again` : null;
}
