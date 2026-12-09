// Registering another ad root (AD_ROOT). adRoot() (ad-root.mjs) accepts an AD_ROOT only when it is the default root or is
// listed here: a sealed file under the default root, written only through this gate (the user's own terminal: no agent
// shell marker, a real terminal, an agent-free parent chain that ends in a terminal). Setup calls it when it runs with an AD_ROOT.
//   registerAdRoot(root, { env, homedir, isTTY, ancestry }) → { ok: true } | { ok: false, why }

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { defaultAdRoot, registeredAdRoots } from "../ad-root.mjs";
import { SEAL_PURPOSE, sealRecord } from "./user-seal.mjs";
import { userOnlyRefusal } from "./user-only.mjs";

export function registerAdRoot(target, { env = process.env, homedir = os.homedir, isTTY, ancestry } = {}) {
  if (!target || !path.isAbsolute(target)) return { ok: false, why: "the root must be an absolute path" };
  const def = defaultAdRoot({ env, homedir });
  if (path.resolve(target) === path.resolve(def)) return { ok: true };
  const refused = userOnlyRefusal({ env, isTTY, ancestry });
  if (refused) return { ok: false, why: refused };
  const roots = [...new Set([...registeredAdRoots(def), path.resolve(target)])];
  const file = path.join(def, "memory", "ad-roots.json");
  const rec = sealRecord({ v: 1, roots }, SEAL_PURPOSE.adRoots, { root: def });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(rec)}\n`, { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
  return { ok: true };
}
