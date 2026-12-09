// doctor's rows for the flow plugin and flows' Codex files (plugin-skills-workflows M6):
//   flows.installed    the plugin is recorded, its files are there, it is turned on (Claude Code)
//   flows.version      flow's version is memory's (they ship together)
//   flows.dependency   memory satisfies flow's range: read from `claude plugin list --json` errors[]
//                      when the CLI is there (never from an exit code); from the plugin files otherwise
//   flows.workflows    whether the Workflow tool is switched off (CLAUDE_CODE_DISABLE_WORKFLOWS), and what then
//   flows.codex        the skill folders and agent files flows wrote into Codex, and their version
//   flows.start        the "start here" commands (at most 8)
// No rows at all when flow isn't installed anywhere: it is optional.

import fs from "node:fs";
import path from "node:path";
import { PRODUCT } from "../product.mjs";
import { cmpVersion } from "../memory/launch/dists.mjs";
import { FLOW_ID, MEMORY_ID, claudeCli, claudeState, flowsLedgerFile, loadErrors, startHere } from "./flows-install.mjs";

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

/** `version` against a comparator list like ">=3.4.0-0 <4" (space = and) → true | false | null (a form we don't read). */
export function satisfies(version, range) {
  if (!version) return null;
  for (const c of String(range).trim().split(/\s+/)) {
    const m = /^(>=|<=|>|<|=)?v?(\d+(?:\.\d+){0,2}(?:-[\w.]+)?)$/.exec(c);
    if (!m) return null;
    const [, op = "=", v] = m;
    const pad = v.includes("-") ? v : v.split(".").concat(["0", "0"]).slice(0, 3).join(".");
    const d = cmpVersion(version, pad);
    if (!{ ">=": d >= 0, "<=": d <= 0, ">": d > 0, "<": d < 0, "=": d === 0 }[op]) return false;
  }
  return true;
}

/** Is the Workflow tool switched off by CLAUDE_CODE_DISABLE_WORKFLOWS (the only switch: 12 v16.4)? */
export const workflowsOff = (env = {}) => /^(1|true|yes|on)$/i.test(String(env.CLAUDE_CODE_DISABLE_WORKFLOWS ?? "").trim());

/**
 * → { rows: [{ code, ok, note, host?, advice? }], start: [{ command, what }] | null }
 * @param {object} ctx  install's context (home, env, root, version, display, command, resolve)
 */
export async function flowsChecks(ctx) {
  const rows = [];
  const add = (code, ok, note, host, advice) => rows.push({ code, ok, note, ...(host ? { host } : {}), ...(advice ? { advice: true } : {}) });
  const st = claudeState(ctx);
  const claudeId = st.flowIds.includes(FLOW_ID) ? FLOW_ID : st.flowIds[0] ?? null;
  const codexItems = (readJson(flowsLedgerFile(ctx.root))?.items ?? []).filter((i) => i?.host === "codex" && (i.kind === "skill-dir" || i.kind === "agent-file"));

  if (claudeId) {
    const e = st.entry(claudeId);
    const manifest = e.installPath ? path.join(e.installPath, ".claude-plugin", "plugin.json") : null;
    const there = Boolean(manifest && fs.existsSync(manifest));
    if (!there) add("flows.installed", false, `${claudeId} is recorded but its files are missing: reinstall it (${ctx.command("install --flows")})`, "claude-code");
    else add("flows.installed", e.enabled, `${claudeId}${e.version ? ` ${e.version}` : ""}${e.enabled ? "" : " is turned off in Claude Code: turn it on in /plugin"}`, "claude-code", !e.enabled);
    if (there) {
      const mem = st.entry(MEMORY_ID);
      if (!mem) add("flows.version", false, `flow needs the ${MEMORY_ID} plugin and it isn't installed: ${ctx.command("install")}, then the /plugin lines it prints`, "claude-code", true);
      else if (e.version && mem.version && e.version !== mem.version) add("flows.version", false, `flow ${e.version} but memory ${mem.version}: they ship together; update both in /plugin (or claude plugin update ${claudeId})`, "claude-code", true);
      else add("flows.version", true, `flow and memory are both ${e.version ?? mem.version ?? "of unknown version"}`, "claude-code");
      // The range check: Claude Code's own verdict when we can ask it.
      const resolved = claudeCli(ctx);
      const range = readJson(manifest)?.dependencies?.find?.((d) => d?.name === PRODUCT.plugin)?.version;
      if (resolved) {
        const r = await loadErrors(ctx, resolved, claudeId).catch(() => ({ checked: false, why: "claude couldn't be run", errors: [] }));
        if (!r.checked) add("flows.dependency", true, `not checked: ${r.why}`, "claude-code");
        else if (r.errors.length) add("flows.dependency", false, `Claude Code can't load flow: ${r.errors.join("; ")}`, "claude-code");
        else add("flows.dependency", true, `Claude Code loads flow with no errors${range ? ` (memory ${range})` : ""}`, "claude-code");
      } else {
        const ok = range && mem?.version ? satisfies(mem.version, range) : null;
        if (ok === null) add("flows.dependency", true, "not checked: claude isn't run here and the plugin's range couldn't be read", "claude-code");
        else add("flows.dependency", ok, ok ? `memory ${mem.version} satisfies ${range} (from the plugin files: claude isn't run here)` : `memory ${mem.version} is outside flow's range ${range}: update memory in /plugin`, "claude-code");
      }
      // Conditional: only the environment switch exists (12 v16.4).
      add(
        "flows.workflows",
        true,
        workflowsOff(ctx.env)
          ? "workflows are off (CLAUDE_CODE_DISABLE_WORKFLOWS is set): the presets run as inline skills, and their guarantees are the model's discretion, not the workflow engine's"
          : "workflows aren't switched off here (CLAUDE_CODE_DISABLE_WORKFLOWS is unset). If your Claude Code plan has them off, the presets run as inline skills too, and their guarantees are the model's discretion",
        "claude-code",
      );
    }
  }
  if (codexItems.length) {
    const gone = codexItems.filter((i) => !fs.existsSync(i.file));
    const skills = codexItems.filter((i) => i.kind === "skill-dir").length;
    const agents = codexItems.length - skills;
    const versions = [...new Set(codexItems.map((i) => i.version).filter(Boolean))];
    if (gone.length) add("flows.codex", false, `${gone.length} of flows' ${codexItems.length} Codex files are missing: ${ctx.command("install --flows")}`, "codex");
    else if (ctx.version && versions.some((v) => cmpVersion(v, ctx.version) < 0)) add("flows.codex", false, `${skills} skill folders and ${agents} agent files, written by ${versions.join(", ")}; memory is ${ctx.version}: ${ctx.command("install --flows")} updates them`, "codex", true);
    else add("flows.codex", true, `${skills} skill folders and ${agents} agent files${versions.length ? `, version ${versions.join(", ")}` : ""}`, "codex");
  }
  if (!claudeId && !codexItems.length) return { rows, start: null };
  const start = startHere({ claude: Boolean(claudeId), command: ctx.command });
  add("flows.start", true, `start here: ${start.map((s) => s.command).join(", ")}`);
  return { rows, start };
}
