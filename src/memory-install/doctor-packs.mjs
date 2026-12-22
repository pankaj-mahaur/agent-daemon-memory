// doctor's rows for the packs (plan, handoff, map, skills; packs-2 plan 3.6), kept apart from doctor.mjs. Each row is
// { code, ok, note, host?, advice? } and its note ends with what to do about it. Reads the packs' own settings and data under adRoot
// and the hook entries of the hosts; nothing of the project being worked on.
//
//   packs.switches   packs on or off, and every switch that is not at its default
//   packs.settings   a settings file whose loosening values are being ignored (not sealed, or copied from another install)
//   packs.integrity  the stored records verify with this install's key ("integrity failed, key changed")
//   packs.map        the project map: accepted by the user or not (and how to accept it)
//   packs.lines      the session-start pack lines can show here (an older `ad session-start` entry owns session start: they cannot)
//   packs.plan-pointer  the plan tools cannot follow a /clear or a resume: the session-start hook runs under a shell wrapper
//   packs.codex      Codex shows them only once the plugin's hooks are trusted in /hooks; what Codex does not get

import { claudePluginEnabled } from "./hosts.mjs";
import { packSettingsFileNote, packSettingsView } from "../packs/settings.mjs";
import { CODEX_LIMITS, CODEX_TRUST_NOTE, LINE_CONDITIONS, NO_LINES_YET, packGroupSurface } from "../packs/group-state.mjs";
import { storeIntegrity } from "../packs/stores.mjs";
import { mapStatus, mapStatusLines } from "../packs/map/status.mjs";
import { wrappedPointerCount } from "../packs/plan/session.mjs";
import { gitRoots } from "../hooks/git-root.mjs";
import { projectBlockStatus } from "../packs/project-setup.mjs";
import { readLedger } from "./ledger.mjs";
import { PRODUCT } from "../product.mjs";

/** What the doctor row says for each state of a project's setup block (packs/project-setup.mjs). */
const BLOCK_NOTES = {
  absent: () => `not set up in this project: tell your agent "set up the ${PRODUCT.plugin} plugin"`,
  current: (s) => `up to date in ${s.file}`,
  outdated: (s) => `the block in ${s.file} is outdated: ask your agent to update it`,
  edited: (s) => `the block in ${s.file} was edited by hand: it is left as it is`,
  newer: (s) => `the block in ${s.file} was written by a newer version: upgrade the plugin`,
  refused: (s) => `the block can't be managed here: ${s.reason}`,
};

/** → { host, note } for this folder, or null: no project, or neither host has the product. */
function projectBlockRow(ctx, cwd, codexSet) {
  const env = ctx.env ?? process.env;
  const host = claudePluginEnabled(ctx.home, env) || readLedger(ctx.root).hosts?.["claude-code"] ? "claude-code" : codexSet ? "codex" : null;
  if (!host) return null;
  const s = projectBlockStatus({ cwd, env, home: ctx.home, host });
  // Outside a git work tree a folder with no block is not worth a row.
  return s && (s.state !== "absent" || gitRoots(cwd)) ? { host, note: BLOCK_NOTES[s.state](s) } : null;
}

/**
 * @param {object} ctx   the installer's context (root, home, env)
 * @param {{ cwd?: string, codexTrust?: {state: string, item?: {locator?: {event?: string}}}[], codexSet?: boolean }} [o]
 *   codexTrust: the trust rows doctor already computed for Codex's hooks (setup.mjs codexTrust); codexSet: Codex has hooks set up here
 */
export async function packsChecks(ctx, { cwd = process.cwd(), codexTrust = [], codexSet = codexTrust.length > 0 } = {}) {
  const rows = [];
  const add = (code, ok, note, host, advice) => rows.push({ code, ok, note, ...(host ? { host } : {}), ...(advice ? { advice: true } : {}) });
  const env = ctx.env ?? process.env;

  const view = packSettingsView({ env });
  const enabled = view.find((s) => s.key === "packs.enabled")?.value !== "off";
  const changed = view.filter((s) => s.key !== "packs.enabled" && s.value !== s.default).map((s) => `${s.key}=${s.value}`);
  add("packs.switches", true, `${enabled ? "packs on" : "packs OFF (packs.enabled=off: no pack runs; turn them on with `packs config packs.enabled=on`)"}${changed.length ? `; not at the default: ${changed.join(", ")}` : "; every switch at its default"} (\`packs status\` lists them)`);

  const note = packSettingsFileNote({ env });
  if (note) add("packs.settings", false, `the settings file ${note === "bad-seal" ? "does not verify (copied from another install, or altered)" : "is not sealed"}: its loosening values are ignored and read as the defaults; run \`packs config\` in your own terminal to write it again`, undefined, true);

  try {
    const i = storeIntegrity(ctx.root);
    if (i.status === "ok" || i.status === "empty") add("packs.integrity", true, i.status === "ok" ? `${i.total} record${i.total === 1 ? "" : "s"} verify` : "nothing recorded yet");
    else add("packs.integrity", false, `${i.message}: records that do not verify are not shown or used (new records verify)`, undefined, true);
  } catch (e) {
    add("packs.integrity", false, `the records could not be read (${e.message}): \`packs status\` says the same`, undefined, true);
  }

  // The plan tools follow a /clear or a resume through a pointer the session-start hook leaves, bound to the host process: a hook started through a
  // shell wrapper has another parent than the server, so the pointer cannot bind and the server keeps the session id from its own start.
  const wrapped = wrappedPointerCount(ctx.root);
  if (wrapped) add("packs.plan-pointer", false, `the plan tools cannot follow a /clear or a resume in ${wrapped} project${wrapped === 1 ? "" : "s"}: the session-start hook runs under a shell wrapper, so its pointer cannot bind to the server (the session id from the server's start is used, and after a /clear a plan may be bound to the earlier session; the typed approve still works). Use the plugin's hooks (exec form) without a wrapper`, undefined, true);

  try {
    const block = projectBlockRow(ctx, cwd, codexSet);
    if (block) add("project.block", true, block.note, block.host);
  } catch {
    // a folder that can't be read adds no row
  }

  if (enabled) {
    // The project map: whether the user accepted this version (an unaccepted or changed map is not shown at session start).
    try {
      const m = mapStatus({ cwd, env, root: ctx.root });
      if (m.present || m.adoptable) add("packs.map", !["never", "changed", "unverified", "unreadable"].includes(m.state), mapStatusLines(m).join("; "), undefined, ["never", "changed", "unverified", "not-a-map"].includes(m.state) || Boolean(m.adoptable));
    } catch {
      // a map that cannot be read adds no row
    }
    const s = await packGroupSurface({ env, home: ctx.home, cwd, pluginEnabled: Boolean(claudePluginEnabled(ctx.home, env)) });
    add("packs.lines", s.claude.state !== "cannot-show", `Claude Code: ${s.claude.note}. ${LINE_CONDITIONS}`, "claude-code", s.claude.state === "cannot-show" || s.claude.state === "not-set-up");
    const untrusted = codexTrust.filter((t) => ["pending", "modified", "unknown", "disabled"].includes(t.state) && /session/i.test(t.item?.locator?.event ?? "")).length > 0;
    if (s.codex.state === "cannot-show") add("packs.codex", false, s.codex.note, "codex", true);
    else if (codexSet) add("packs.codex", !untrusted, untrusted ? `pack lines cannot show on Codex yet: ${CODEX_TRUST_NOTE}` : `the session-start hook is trusted${(await import("../packs/session-group.mjs")).hasPackLines() ? ", so the pack lines show" : ` (${NO_LINES_YET})`}`, "codex", untrusted);
    if (codexSet) add("packs.codex.limits", true, CODEX_LIMITS.join(" "), "codex");
  }
  return rows;
}
