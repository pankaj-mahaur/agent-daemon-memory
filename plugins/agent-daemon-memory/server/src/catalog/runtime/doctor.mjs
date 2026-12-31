// The read verbs over what is installed: `status`, `verify`, `doctor`. Nothing here writes; they read
// the disk, so a hand-removed folder is never claimed.
import fs from "node:fs";
import path from "node:path";
import { CATALOG_TOOLS } from "../../mcp/catalog-tools.mjs";
import { ownVersion } from "../../memory/own-version.mjs";
import { metaOfText } from "../../packs/skill-index.mjs";
import { packSetting, packSettingSet } from "../../packs/settings.mjs";
import { drifted, statusRows } from "./drift.mjs";
import { LIVE_HOSTS, SCOPES, baseText, fromAnchor, installState, listInstalls, liveText, nameOf, placeOf, shown } from "./installed.mjs";
import { LISTED_MAX, LISTED_MAX_CHARS, checkedRecord, listedInstalls } from "./install.mjs";
import { catalogLedgerFile, readMarker } from "./ledger.mjs";
import { SERVED } from "./serve.mjs";
import { below, sha256 } from "./safe-fs.mjs";

const STALE_MONTHS = 9;

const rowLine = (r) =>
  [
    `${r.as}${r.as === r.id ? "" : ` (${r.id})`} | ${r.scope} | ${r.host} | v${r.version}${r.latest && r.latest !== r.version ? ` (v${r.latest} is out)` : ""}`,
    `${r.state}${r.state === "renamed" ? ` to ${r.to}` : ""}${r.pinned ? ", pinned" : ""}${r.listed ? ", listed" : ""}${r.status && r.status !== "accepted" && r.status !== r.state ? `, ${r.status}` : ""}`,
    r.path,
    ...(r.adapted ? [`adapted from ${r.adapted}`] : []),
    ...(r.pending ? [`merge waiting: ${r.pending}`] : []),
  ].join(" | ");

export function statusText(ctx, { drift = false } = {}) {
  const rows = statusRows(ctx).filter((r) => !drift || drifted(r));
  if (!rows.length) return drift ? "catalog status --drift\nnothing is behind, adapted or waiting for a merge" : "catalog status\nnothing is installed from the catalog here";
  return [drift ? "catalog status --drift" : "catalog status", ...rows.map(rowLine)].join("\n");
}

/** Installed copies against their records, the ledger and this catalog's lock. -> { rows: [{ name, problems }] } */
export function verifyInstalls(ctx) {
  let ledger = [];
  try {
    ledger = JSON.parse(fs.readFileSync(catalogLedgerFile(ctx.root), "utf8")).items;
  } catch {
    // no ledger yet: the next write rebuilds it
  }
  return listInstalls(ctx).map((install) => {
    const state = installState(ctx, install);
    const problems = [];
    const notes = [];
    if (state.state === "blocked") problems.push(state.why);
    if (state.state === "missing") problems.push("its files are gone");
    if (install.untracked) notes.push("no base copy on this machine, so edits can't be told");
    else if (install.byMarker && !state.edited.length) notes.push("known by the hash in its marker, not by this catalog's text");
    else if (state.state !== "missing" && state.edited.length) problems.push(`edited since install: ${state.edited.join(", ")}`);
    if (state.state === "newer") notes.push(`newer than this program's catalog (v${state.latest}): update the program`);
    else if (state.row && state.row.sha !== install.sha) problems.push(`lags the catalog (installed v${install.version}, catalog v${state.latest})`);
    if (!state.row) problems.push("not in this catalog");
    if (state.state !== "blocked" && state.state !== "missing") {
      const place = placeOf(ctx, install);
      for (const f of install.files) {
        const base = install.adopted ? null : baseText(ctx, install, f.path);
        if (base !== null && sha256(base) !== f.sha256) problems.push(`the base copy of ${f.path} changed`);
      }
      if (install.form === "skill") {
        const marker = readMarker(below(place.anchor, fromAnchor(place, install.as)).file);
        if (marker && (marker.sha !== install.sha || marker.id !== install.id)) problems.push("its marker differs from the record");
        const skill = liveText(place, `${install.as}/SKILL.md`);
        if (skill !== null && !install.derives && !skill.includes(`catalog-sha: "${install.sha}"`) && !state.edited.length) problems.push("SKILL.md has no matching source stamp");
      }
    }
    const inLedger = ledger.some((r) => r.kind === "catalog-file" && r.host === install.host && r.locator?.scope === install.scope && r.locator?.key === install.key && r.locator?.name === nameOf(install));
    if (!inLedger && !install.untracked) notes.push("not in the ledger (the next catalog write adds it)");
    return { name: install.as, id: install.id, scope: install.scope, host: install.host, problems, notes };
  });
}

export function verifyText(rows) {
  if (!rows.length) return "catalog verify\nnothing is installed from the catalog here";
  return [
    "catalog verify",
    ...rows.map((r) => `${r.problems.length ? "differs" : "ok"} | ${r.name} [${r.scope}, ${r.host}]${[...r.problems, ...r.notes].length ? `: ${[...r.problems, ...r.notes].join("; ")}` : ""}`),
  ].join("\n");
}

const old = (checked, now) => {
  const at = new Date(checked ?? "");
  if (Number.isNaN(at.getTime())) return false;
  const limit = new Date(at);
  limit.setMonth(limit.getMonth() + STALE_MONTHS);
  return limit < now;
};

/** Skill names found in more than one skill folder a host of this machine reads. */
function duplicates(ctx, names) {
  const found = new Map();
  const dirs = new Set(SCOPES.flatMap((scope) => LIVE_HOSTS.map((host) => placeOf(ctx, { form: "skill", host, scope })?.dir)).filter(Boolean));
  const plugin = ctx.env.CLAUDE_PLUGIN_ROOT;
  if (plugin && path.isAbsolute(plugin)) dirs.add(path.join(plugin, "skills"));
  for (const dir of dirs) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      try {
        const name = metaOfText(fs.readFileSync(path.join(dir, entry, "SKILL.md"), "utf8").slice(0, 12 * 1024), entry).name;
        if (names.has(name)) found.set(name, [...(found.get(name) ?? []), shown(ctx, "user", dir)]);
      } catch {
        // not a skill folder
      }
    }
  }
  return [...found].filter(([, where]) => where.length > 1);
}

const folderBytes = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? folderBytes(path.join(dir, e.name)) : fs.lstatSync(path.join(dir, e.name)).size), 0);
  } catch {
    return 0;
  }
};

/** doctor's rows: [{ code, ok, note }]. */
export function doctorRows(ctx, { now = new Date() } = {}) {
  const rows = [];
  const add = (code, ok, note) => rows.push({ code, ok, note });
  const { index, env } = ctx;

  const serve = packSetting("catalog.serve", { env });
  const off = packSettingSet("catalog.serve", { env })
    ? " (your setting: the Claude Code plugin lists no catalog tools; an entry with --packs catalog still does)"
    : " (the default: the Claude Code plugin and an entry with --packs catalog list the tools)";
  add("catalog.serve", true, `catalog.serve=${serve}${serve === "on" ? `, ${CATALOG_TOOLS.length} read tools` : off}`);

  let damaged = null;
  try {
    for (const row of index.rows.filter((r) => SERVED.includes(r.status))) checkedRecord(index, row);
  } catch (e) {
    damaged = e.message;
  }
  const version = ownVersion();
  add("catalog.index", !damaged && index.version === version, damaged ?? (index.version === version ? `data ${index.version}, ${index.rows.length} items, texts match the lock` : `data ${index.version}, program ${version}: update to one version`));

  const installs = listInstalls(ctx);
  for (const host of LIVE_HOSTS) {
    const listed = listedInstalls(installs, host);
    const chars = listed.reduce((n, i) => n + i.chars, 0);
    const typed = SCOPES.map((scope) => `${installs.filter((i) => i.host === host && i.scope === scope && i.form === "skill" && !i.listed).length} ${scope}`).join(", ");
    if (!installs.some((i) => i.host === host)) continue;
    add("catalog.budget", chars <= LISTED_MAX_CHARS && listed.length <= LISTED_MAX, `${host}: listed ${chars} of ${LISTED_MAX_CHARS} characters, ${listed.length} of ${LISTED_MAX} entries; typed skills: ${typed}`);
  }

  const states = installs.map((install) => ({ install, ...installState(ctx, install) }));
  const count = (s) => states.filter((x) => x.state === s).length;
  const deprecated = states.filter((x) => x.row && ["deprecated", "superseded"].includes(x.row.status)).length;
  const overdue = states.filter((x) => x.row && old(index.item(x.row.id)?.meta.checked, now)).length;
  const bad = states.filter((x) => ["missing", "blocked", "removed", "retired", "renamed"].includes(x.state));
  add(
    "catalog.installed",
    !bad.length,
    `${installs.length} installed: ${count("current")} current, ${count("edited")} edited, ${count("behind") + count("both")} behind, ${count("newer") ? `${count("newer")} newer than this program, ` : ""}${deprecated} deprecated, ${overdue} not checked for ${STALE_MONTHS} months${bad.length ? `; needs a look: ${bad.map((x) => `${x.install.as} (${x.state})`).join(", ")}` : ""}`,
  );

  const twice = duplicates(ctx, new Set(installs.filter((i) => i.form === "skill").map((i) => i.as)));
  add("catalog.overlap", !twice.length, twice.length ? twice.map(([name, where]) => `${name} is in ${where.join(" and ")}`).join("; ") : "no installed name is in two skill folders");
  add("catalog.log", true, `usage log ${Math.round(folderBytes(path.join(ctx.root, "memory", "catalog-usage")) / 1024)} KB`);
  return rows;
}

export const doctorText = (rows) => ["catalog doctor", ...rows.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.code} | ${r.note}`)].join("\n");
