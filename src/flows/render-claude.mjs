// Rendering the flows sources into the Claude Code plugin's text: skills/<name>/SKILL.md for presets and blocks, agents/<role>.md, and
// workflows/<x>-run.js with the caps and tier tables as constants. Pure: sources in, a sorted
// { path: text } out; goldens pin every byte. F1b's buildFlows() writes this tree with the
// plugin's manifest, server/ and bin/.

import { compose } from "./compose.mjs";
import { argsText } from "./args-contract.mjs";
import { EXTRA_FAMILIES, tierTable } from "./tiers.mjs";
import { PRODUCT } from "../product.mjs";
import { CORE_PRESETS, MODE_PRESETS, modeVars } from "./modes.mjs";
import { HARD_RULE, MODE_NAMES, PACES, STRICTNESS, WRITERS } from "../work-mode-core.mjs";

/** The plugin's name and command prefix: /flow:build. */
export const PREFIX = "flow";

/** The injected `flows context` command: arguments only, no env. */
export const contextCommand = (section, preset = null) =>
  `!\`node "\${CLAUDE_PLUGIN_ROOT}/server/flows.mjs" context --host claude-code --project "\${CLAUDE_PROJECT_DIR}"${section ? ` --section ${section}` : ""}${preset ? ` --session "\${CLAUDE_SESSION_ID}" --preset ${preset}` : ""}\``;

/** The same command, to run once more with a one-word work-mode override (the model runs it; the code applies the word). */
export const overrideCommand = (preset) => `node "\${CLAUDE_PLUGIN_ROOT}/server/flows.mjs" context --host claude-code --project "\${CLAUDE_PROJECT_DIR}" --session "\${CLAUDE_SESSION_ID}" --preset ${preset} --override <name>`;

/** The run-state command the main thread runs at a run's start and end. */
const STATE_CMD = 'node "${CLAUDE_PLUGIN_ROOT}/server/flows.mjs" state';

/** The one allowed-tools entry a skill with an injection may carry (scoped to the command). */
export const CONTEXT_ALLOWED_TOOLS = 'Bash(node "${CLAUDE_PLUGIN_ROOT}/server/flows.mjs" context:*)';

const ROUND_WORDS = { build: "review rounds", iterate: "rounds", critique: "round", parallel: "fix rounds", fix: "review round", project: "plan-review rounds" };

/** The caps sentence a preset's text carries, from tiers.json. */
export function capsText(table, preset) {
  const c = table.presets[preset];
  if (!c) throw new Error(`no caps for preset ${preset}`);
  const bits = [`wave ${c.wave}`];
  if (c.perRound) bits.push(`at most ${c.perRound} agents per round`);
  bits.push(`at most ${c.perRun} agents per run`);
  bits.push(`at most ${c.rounds} ${ROUND_WORDS[preset] ?? "rounds"}`);
  if (c.parts) bits.push(`at most ${c.parts} parts`);
  return bits.join(", ");
}

const LITE_ROLES = (table) => table.roles.filter((r) => r !== "implementer-skills" && r !== "researcher");
const FULL_ROLES = (table) => table.roles.filter((r) => r !== "implementer-skills");
const cell = (c) => `${c.model ?? "-"}/${c.effort ?? "session"}`;

/**
 * The default profile's rows as a Markdown table (the presets' fallback when injection is off).
 * The lite table leaves out the researcher, which only `project` spawns; `full` adds its column.
 */
export function fallbackTable(table, full = false) {
  const t = tierTable(table, "default");
  const roles = full ? FULL_ROLES(table) : LITE_ROLES(table);
  const head = `| session | ${roles.join(" | ")} |`;
  const rule = `|---|${roles.map(() => "---").join("|")}|`;
  const rows = table.families.map((f) => `| ${f} | ${roles.map((r) => cell(t[f][r])).join(" | ")} |`);
  return [head, rule, ...rows].join("\n");
}

/** The constants block a workflow script gets: its caps and every profile's tier table. */
export function workflowConstants(table, preset) {
  const c = table.presets[preset];
  const caps = { wave: c.wave, perRun: c.perRun, rounds: c.rounds, perRound: c.perRound ?? null, ...(c.parts ? { parts: c.parts } : {}) };
  const families = [...table.families, ...EXTRA_FAMILIES];
  const profiles = Object.keys(table.profiles);
  const lines = [
    "// Generated from flows/tiers.json at build time: the caps and the tier table are constants.",
    "const FLOWS = Object.freeze({",
    `  prefix: ${JSON.stringify(PREFIX)},`,
    `  families: ${JSON.stringify(families)},`,
    `  profiles: ${JSON.stringify(profiles)},`,
    `  modes: ${JSON.stringify(MODE_NAMES.filter((m) => m !== "auto"))},`,
    `  modeRule: ${JSON.stringify(HARD_RULE)},`,
    `  modeWriters: ${JSON.stringify([...WRITERS])},`,
    `  modePaces: ${JSON.stringify([...PACES])},`,
    `  modeRank: ${JSON.stringify(STRICTNESS)},`,
    `  caps: Object.freeze(${JSON.stringify(caps)}),`,
    "  tiers: {",
  ];
  for (const p of profiles) {
    const t = tierTable(table, p);
    lines.push(`    ${JSON.stringify(p)}: {`);
    for (const f of families) lines.push(`      ${JSON.stringify(f)}: ${JSON.stringify(t[f])},`);
    lines.push("    },");
  }
  lines.push("  },", "})");
  return lines.join("\n");
}

const q = (s) => JSON.stringify(String(s));

function skillFront(item, vars) {
  const f = item.front;
  const typed = item.kind === "preset" || f.invocation === "typed";
  const out = ["---", `name: ${f.name}`, `description: ${q(compose(f.description ?? "", { parts: {}, vars }))}`];
  if (f["argument-hint"]) out.push(`argument-hint: ${q(f["argument-hint"])}`);
  if (typed) out.push("disable-model-invocation: true");
  if (f.context) out.push(`allowed-tools: ${CONTEXT_ALLOWED_TOOLS}`);
  out.push("---", "");
  return out.join("\n");
}

function agentFront(role, vars) {
  const f = role.front;
  return ["---", `name: ${f.name}`, `description: ${q(compose(f.description ?? "", { parts: {}, vars }))}`, `tools: ${(f.tools ?? []).join(", ")}`, "---", ""].join("\n");
}

/** Frontmatter keys each source kind may carry; anything else (a `model`, say) fails the build. */
export const SOURCE_KEYS = Object.freeze({
  preset: ["name", "description", "argument-hint", "context", "script"],
  block: ["name", "description", "argument-hint", "invocation", "context"],
  role: ["name", "description", "tools"],
});

function checkKeys(kind, s) {
  for (const k of Object.keys(s.front)) if (!SOURCE_KEYS[kind].includes(k)) throw new Error(`${s.file}: frontmatter key ${k} isn't allowed in a ${kind}`);
  if (s.front.name !== s.name) throw new Error(`${s.file}: name ${s.front.name} differs from the file name`);
}

const tidy = (s) => s.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";

/**
 * The Claude Code plugin's flows text.
 * @param {ReturnType<import("./sources.mjs").loadSources>} src
 * @returns {Record<string,string>} path → text, sorted by path
 */
export function renderClaude(src) {
  const table = src.tiers;
  const base = { pkg: PRODUCT.bin, f: PREFIX, "second-opinion": 'node "${CLAUDE_PLUGIN_ROOT}/server/flows.mjs" second-opinion run --from claude',
    // The plugin's scripts run by path: claude.ai refuses a plugin with a bin/ folder .
    "apply-cmd": '"${CLAUDE_PLUGIN_ROOT}/scripts/flows-apply"', "state-cmd": STATE_CMD,
    "pointer-check-cmd": '"${CLAUDE_PLUGIN_ROOT}/scripts/flows-pointer-check"', "fallback-table": fallbackTable(table), "fallback-table-full": fallbackTable(table, true) };
  const out = {};
  const put = (p, text) => {
    if (p in out) throw new Error(`two sources render to ${p}`);
    out[p] = text;
  };
  for (const [kind, list] of [["preset", src.presets], ["block", src.blocks]]) {
    for (const s of list) {
      checkKeys(kind, s);
      const item = { ...s, kind };
      const script = s.front.script ?? "";
      const preset = script.replace(/-run$/, "");
      const wf = src.workflows.find((w) => w.name === script);
      const args = wf ? argsText(src.prelude, wf.text) : { block: "", docs: "" };
      const vars = {
        ...base,
        script,
        "init-cmd": `${STATE_CMD} init --project "\${CLAUDE_PROJECT_DIR}" --session "\${CLAUDE_SESSION_ID}" --preset ${preset}`,
        "args-keys": args.block,
        "args-docs": args.docs,
        caps: table.presets[preset] ? capsText(table, preset) : "",
        "context-command": contextCommand(s.front.context === true ? null : s.front.context || null, CORE_PRESETS.includes(preset) ? preset : null),
        ...(MODE_PRESETS.includes(preset) ? modeVars(preset, { overrideCommand: CORE_PRESETS.includes(preset) ? overrideCommand(preset) : "" }) : {}),
      };
      put(`skills/${s.front.name}/SKILL.md`, tidy(skillFront(item, vars) + compose(s.body, { parts: src.parts, vars })));
    }
  }
  for (const r of src.roles) checkKeys("role", r);
  for (const r of src.roles) put(`agents/${r.front.name}.md`, tidy(agentFront(r, base) + compose(r.body, { parts: src.parts, vars: base })));
  for (const w of src.workflows) {
    const preset = w.name.replace(/-run$/, "");
    if (!table.presets[preset]) throw new Error(`${w.file}: no preset ${preset} in tiers.json`);
    const text = compose(w.text, { parts: {}, vars: base })
      .replace("/* @flows:constants */", () => workflowConstants(table, preset))
      .replace("/* @flows:prelude */", () => src.prelude.replace(/\n+$/, ""));
    put(`workflows/${w.name}.js`, tidy(text));
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}
