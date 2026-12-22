// The body of a catalog template, for the wrap-up's `template` field on a new doc.
import { bodyOf } from "../../catalog/runtime/item.mjs";
import { lookup, openCatalog } from "../../catalog/runtime/serve.mjs";
import { packSetting } from "../settings.mjs";

/** → { ok:true, body }, { ok:false, why }, or null with the packs off (the field is then not read). */
export function templateOf(id, { env = process.env } = {}) {
  if (packSetting("packs.enabled", { env }) === "off") return null;
  let found;
  try {
    found = lookup(openCatalog({ env }), id);
  } catch {
    return { ok: false, why: `the catalog data can't be read, so template ${id} can't be checked: leave "template" out` };
  }
  if (found.refused || found.record.meta.kind !== "template") return { ok: false, why: `no template ${id} in the catalog` };
  return { ok: true, body: bodyOf(found.record.body) };
}
