// What is installed, one row each, and what of it has drifted from the catalog: the rows `status`
// prints and the `catalog-drift` block of the wrap-up brief. Nothing here writes.
import path from "node:path";
import { packSetting } from "../../packs/settings.mjs";
import { cachedFacts } from "./answers.mjs";
import { installContext, installState, listInstalls, pendingFiles, pendingTail, placeOf, shown } from "./installed.mjs";
import { openCatalog } from "./serve.mjs";

export const DRIFT_MAX = 400;

const spotOf = (ctx, install) => {
  const place = placeOf(ctx, install);
  return install.form === "skill" ? path.join(place.dir, install.as) : path.join(place.dir, ...(install.files[0]?.path ?? install.as).split("/"));
};

/** One row per install, as plain data. */
export function statusRows(ctx) {
  const pending = pendingFiles(ctx);
  return listInstalls(ctx).map((install) => {
    const state = installState(ctx, install);
    const waiting = pending.find((p) => p.id === install.id && p.key === install.key && p.tail === pendingTail(install));
    return {
      id: install.id, as: install.as, kind: install.kind, scope: install.scope, host: install.host, version: install.version, latest: state.latest,
      state: state.state, status: state.row?.status ?? null, pinned: Boolean(install.pinned), listed: Boolean(install.listed),
      path: shown(ctx, install.scope, spotOf(ctx, install)), pending: waiting ? shown(ctx, "user", waiting.file) : null, to: state.to ?? null,
      edited: state.edited,
      ...(install.derives ? { adapted: install.derives } : {}),
    };
  });
}

const DRIFTED = ["behind", "both", "renamed", "retired", "removed"];
// A newer install's status comes from older data, so it says nothing.
export const drifted = (row) => DRIFTED.includes(row.state) || Boolean(row.pending) || (row.state !== "newer" && row.status !== null && row.status !== "accepted");

/**
 * `head`, then one line per group `[label, names]`, as many names as fit `max`; the rest are counted.
 * A group that does not get one name in is only counted.
 */
function fit(head, groups, max) {
  let text = head;
  let uncounted = 0;
  const tail = 16; // room for the last "(+N more)"
  for (const [label, names] of groups) {
    let line = "";
    let taken = 0;
    for (const name of names) {
      const next = line ? `${line}, ${name}` : `${label}: ${name}`;
      if (text.length + 1 + next.length + tail > max) break;
      line = next;
      taken++;
    }
    uncounted += names.length - taken;
    if (line) text += `\n${line}`;
  }
  return (uncounted ? `${text}\n(+${uncounted} more)` : text).slice(0, max);
}

/** The `catalog-drift` brief block, or null when nothing installed here has drifted. */
export function driftBlock({ cwd, env = process.env } = {}) {
  if (packSetting("packs.enabled", { env }) === "off") return null;
  const index = openCatalog({ env });
  return driftOf(installContext({ index, cwd, env }));
}

/** -> { title, text } for what has drifted in the context's project and account, or null. */
export function driftOf(ctx) {
  const rows = statusRows(ctx).filter(drifted);
  const merges = rows.filter((r) => r.pending);
  const behind = rows.filter((r) => !r.pending && (r.state === "behind" || r.state === "both") && !r.pinned).map((r) => `${r.as} v${r.version}->v${r.latest}`);
  const gone = rows.filter((r) => !r.pending && (["renamed", "retired", "removed"].includes(r.state) || (r.status !== null && r.status !== "accepted"))).map((r) => r.as);
  if (!merges.length && !behind.length && !gone.length) return null;
  const facts = (cachedFacts(ctx.projectDir, { env: ctx.env, dataDir: ctx.index.dir }).stack ?? []).slice(0, 3);
  const groups = [
    ...merges.map((r) => ["merge waiting", [`${r.as} v${r.latest}, ${r.pending}`]]),
    ["behind", behind],
    ["old or gone", [...new Set(gone)]],
    ["project", facts],
  ];
  return { title: "Catalog drift", text: fit("Catalog installs to look at (the user runs catalog update):", groups, DRIFT_MAX) };
}
