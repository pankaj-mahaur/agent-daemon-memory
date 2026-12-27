// What every write verb shares: one lock, the leftovers of a stopped run finished first, the record
// written beside each change, and the ledger and skill index brought in step at the end.
import path from "node:path";
import { acquireLockWithin } from "../../lock.mjs";
import { refreshIndex } from "../../packs/skill-index.mjs";
import { LIVE_HOSTS, SCOPES, areaOf, dropRecord, fromAnchor, listInstalls, nameOf, placeOf, undoneRecords } from "./installed.mjs";
import { LEDGER_MAX, MARKER, USER_KEY, installRows, markerText, openCatalogLedger, recordInstall, saveCatalogLedger } from "./ledger.mjs";
import { filesSha } from "./marker.mjs";
import { below, recoverStaging } from "./safe-fs.mjs";

export const markerFor = (r) =>
  markerText({ id: r.id, version: r.version, sha: r.sha, as: r.as, host: r.host, scope: r.scope, installedAt: r.installedAt, base: `${r.id}@${r.version}`, files_sha: filesSha(r.files), ...(r.listed ? { listed: true, chars: r.chars } : {}), ...(r.derives ? { derives: r.derives } : {}) });

/** Where the ledger files an install; `dir` keeps two config folders of one account apart. */
export const rowsAt = (ctx, install) => ({ host: install.host, scope: install.scope, key: install.key, area: areaOf(install.form), name: nameOf(install), dir: placeOf(ctx, install).dir });

/** The ledger's rows of one install; a pin and the adapted mark live on its item row. */
export function recordRows(ctx, ledger, install) {
  recordInstall(ledger, { ...rowsAt(ctx, install), item: { id: install.id, version: install.version, sha: install.sha }, files: install.files });
  const { item } = installRows(ledger, rowsAt(ctx, install));
  if (install.pinned) item.pinned = true;
  else delete item.pinned;
  if (install.derives) item.adapted = true;
  else delete item.adapted;
}

/** Rebuild what the ledger says of this project and this account from what is on disk. */
function syncLedger(ctx, ledger) {
  const installs = listInstalls(ctx).filter((i) => !i.untracked);
  const userDirs = LIVE_HOSTS.flatMap((host) => ["skill", "agent"].map((form) => placeOf(ctx, { form, host, scope: "user" })?.dir)).concat(ctx.root).filter(Boolean);
  const slot = (host, scope, key, area, name) => [host, scope, key, area, name].join("\0");
  const have = new Set(installs.map((i) => slot(i.host, i.scope, i.key, areaOf(i.form), nameOf(i))));
  ledger.items = ledger.items.filter((r) => {
    const at = r.locator ?? {};
    const ours = at.key === USER_KEY ? userDirs.some((d) => String(r.file).startsWith(d + path.sep)) : Boolean(ctx.key) && at.key === ctx.key;
    return !ours || have.has(slot(r.host, at.scope, at.key, at.area, at.name));
  });
  for (const install of installs) if (!installRows(ledger, rowsAt(ctx, install)).item) recordRows(ctx, ledger, install);
  // Other projects' rows only copy their records: past the cap they go, and come back at that project's next write.
  if (ledger.items.length > LEDGER_MAX) ledger.items = ledger.items.filter((r) => [ctx.key, USER_KEY].includes(r.locator?.key));
}

/** The catalog's write lock, with the leftovers of a stopped run and of an undo cleared first. -> release(). */
export async function catalogLock(ctx) {
  const release = await acquireLockWithin("catalog-write", { dir: path.join(ctx.root, "locks") });
  try {
    ctx.register();
    for (const scope of SCOPES) {
      for (const host of LIVE_HOSTS) {
        const place = placeOf(ctx, { form: "skill", host, scope });
        if (!place) continue;
        try {
          below(place.anchor, fromAnchor(place, MARKER)); // no link on the way
          for (const kept of recoverStaging(place.dir)) process.emitWarning(`a stopped catalog update left your earlier folder; its place was taken since, so it is kept at ${kept}`);
        } catch {
          // a folder that may not be written has nothing of ours to finish
        }
      }
    }
    for (const record of undoneRecords(ctx)) dropRecord(ctx, record);
  } catch (e) {
    release();
    throw e;
  }
  return release;
}

/** Run one write under the catalog's lock. `fn(ledger)` changes files and records. */
export async function catalogWrite(ctx, fn) {
  const release = await catalogLock(ctx);
  try {
    const opened = openCatalogLedger(ctx.root);
    if (opened.refuse) throw new Error(opened.refuse);
    try {
      return await fn(opened.ledger);
    } finally {
      syncLedger(ctx, opened.ledger);
      const full = await saveCatalogLedger(ctx.root, opened.ledger);
      if (full) process.emitWarning(full);
      // A skill installed mid-session is logged only once the index names it.
      if (ctx.key) refreshIndex({ root: ctx.root, projectKey: ctx.key, cwd: ctx.projectDir, env: ctx.env });
    }
  } finally {
    release();
  }
}
