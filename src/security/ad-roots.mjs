// Registering another ad root (AD_ROOT). adRoot() (ad-root.mjs) accepts an AD_ROOT only when it is the default root or is
// listed here: a sealed file under the default root, written only through the user-only gate (security/user-only.mjs: no agent
// shell marker, a real terminal, no agent above, and the dialog code typed back, whatever the ancestry says). Setup calls it
// when it runs with an AD_ROOT.
//   registerAdRoot(root, { env, homedir, isTTY, ancestry, ask, out, dialog }) → Promise<{ ok: true } | { ok: false, why }>

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { defaultAdRoot, registeredAdRoots } from "../ad-root.mjs";
import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "./user-seal.mjs";
import { userOnlyConfirm } from "./user-only.mjs";

export async function registerAdRoot(target, { env = process.env, homedir = os.homedir, isTTY, ancestry, ask, out, dialog } = {}) {
  if (!target || !path.isAbsolute(target)) return { ok: false, why: "the root must be an absolute path" };
  const def = defaultAdRoot({ env, homedir });
  if (path.resolve(target) === path.resolve(def)) return { ok: true };
  const c = await userOnlyConfirm({ env, isTTY, ancestry, dialog, ...(ask ? { ask } : {}), ...(out ? { out } : {}) });
  if (!c.ok) return { ok: false, why: c.text };
  const roots = [...new Set([...registeredAdRoots(def), path.resolve(target)])];
  const file = path.join(def, "memory", "ad-roots.json");
  ensureSealKey(def); // (past the user-only gate)
  const rec = sealRecord({ v: 1, roots }, SEAL_PURPOSE.adRoots, { root: def });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(rec)}\n`, { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
  return { ok: true };
}
