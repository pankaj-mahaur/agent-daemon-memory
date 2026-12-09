// Structure checks on the rendered flows tree: typed presets and blocks, roles without `model`, read-only roles without a shell,
// the Skill tool only on the skills variant, no host-bundled name, and every workflow
// agent() call with an agentType. Pure: { path: text } in, findings out.

import { parseFrontmatter } from "./sources.mjs";
import { HOST_BUNDLED, MEMORY_AGENTS, MODEL_SKILLS, PRESETS, READ_ONLY_ROLES, READ_TOOLS, SKILL_ROLE, TYPED_BLOCKS, LATER_BLOCKS, VERIFY_ROLE_TOOLS, VERIFY_ROLES, WEB_ROLES, WEB_TOOLS, verifyToolNames } from "./catalog.mjs";
import { CONTEXT_ALLOWED_TOOLS } from "./render-claude.mjs";

const META = /^export const meta = \{ name: '([a-z][a-z0-9-]*)', description: '([^'\\\n]*)' \}$/;

/** Each `agent(…)` call in a script: its argument text (parentheses matched, strings skipped). */
export function agentCalls(js) {
  const calls = [];
  const re = /(?<![\w$.])agent\s*\(/g;
  let m;
  while ((m = re.exec(js))) {
    let depth = 1;
    let i = re.lastIndex;
    let quote = null;
    for (; i < js.length && depth > 0; i++) {
      const c = js[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = null;
      } else if (c === "'" || c === '"' || c === "`") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    calls.push({ at: m.index, args: js.slice(re.lastIndex, i - 1) });
  }
  return calls;
}

/** Findings for a rendered tree: [{ file, rule, message }]. */
export function validateTree(tree) {
  const out = [];
  const add = (file, rule, message) => out.push({ file, rule, message });
  const names = [];

  for (const [file, text] of Object.entries(tree)) {
    if (file.startsWith("skills/")) {
      const dir = file.split("/")[1];
      const { front } = parseFrontmatter(text, file);
      names.push([file, front.name], [file, dir]);
      if (front.name !== dir) add(file, "name", `name ${front.name} differs from its folder ${dir}`);
      const typed = front["disable-model-invocation"] === true;
      if ((PRESETS.includes(dir) || TYPED_BLOCKS.includes(dir) || LATER_BLOCKS.includes(dir)) && !typed) add(file, "typed", "a preset or typed block must carry disable-model-invocation: true (0 listing cost, main thread stays on the user's model)");
      if (MODEL_SKILLS.includes(dir) && typed) add(file, "typed", `${dir} is self-triggering: it must not be typed only`);
      if (![...PRESETS, ...TYPED_BLOCKS, ...LATER_BLOCKS, ...MODEL_SKILLS].includes(dir)) add(file, "catalog", `${dir} isn't in the catalog`);
      const injects = /!`[^`\n]*`/.test(text.replace(/^---\n[\s\S]*?\n---\n/, ""));
      if ("allowed-tools" in front && front["allowed-tools"] !== CONTEXT_ALLOWED_TOOLS) add(file, "allowed-tools", `allowed-tools must be exactly ${CONTEXT_ALLOWED_TOOLS}`);
      if (injects && front["allowed-tools"] !== CONTEXT_ALLOWED_TOOLS) add(file, "allowed-tools", "an injected command needs the scoped allowed-tools entry (else the preset aborts where the session can't prompt)");
      if ("model" in front || "effort" in front) add(file, "skill-model", "a flows skill sets no model or effort: the main thread stays on the user's choice");
    } else if (file.startsWith("agents/")) {
      const { front } = parseFrontmatter(text, file);
      const role = file.slice("agents/".length, -3);
      names.push([file, front.name], [file, role]);
      if (front.name !== role) add(file, "name", `name ${front.name} differs from its file ${role}`);
      if (MEMORY_AGENTS.includes(role)) add(file, "memory-agent", `${role} belongs to the memory plugin: flows reuses it by name and ships no copy`);
      if ("model" in front) add(file, "agent-model", "a role file carries no model: the run passes a per-call alias only where the tier rule gives one");
      const tools = String(front.tools ?? "").split(",").map((t) => t.trim()).filter(Boolean);
      if (!tools.length) add(file, "tools", "a role lists its tools");
      // The memory server's verify tools belong to the tester (verify_run, verify_trust) and the validator (verify_status only), exactly those, and no other MCP tool to any role.
      const verifyNames = VERIFY_ROLES.includes(role) ? verifyToolNames(VERIFY_ROLE_TOOLS[role]) : [];
      const mcp = tools.filter((t) => t.startsWith("mcp__"));
      if (VERIFY_ROLES.includes(role)) {
        const missing = verifyNames.filter((t) => !tools.includes(t));
        if (missing.length) add(file, "verify-tools", `${role} lists ${VERIFY_ROLE_TOOLS[role].join(" and ")} by both prefixes; missing ${missing.join(", ")}`);
      }
      const strayMcp = mcp.filter((t) => !verifyNames.includes(t));
      if (strayMcp.length) add(file, "mcp-tools", `${role} gets no MCP tool but ${VERIFY_ROLES.includes(role) ? VERIFY_ROLE_TOOLS[role].join(" and ") : "none"} (the tester: verify_run and verify_trust; the validator: verify_status only), not ${strayMcp.join(", ")}`);
      if (READ_ONLY_ROLES.includes(role)) {
        // A web role reads the web only: web tools and repo-reading tools never meet in one role.
        const allowed = WEB_ROLES.includes(role) ? WEB_TOOLS : READ_TOOLS;
        // The validator's verify_status is the one read-only exception: it reads the engine's last record and writes nothing.
        // verify_run and verify_trust write the engine's state and run the repo's scripts, so a read-only role never gets them.
        const extra = tools.filter((t) => !allowed.includes(t) && !verifyNames.includes(t));
        if (extra.length) add(file, "read-only", `a read-only role gets only ${allowed.join(", ")}, not ${extra.join(", ")}`);
      } else if (tools.some((t) => WEB_TOOLS.includes(t))) {
        add(file, "web-tools", `only ${WEB_ROLES.join(", ")} gets web tools`);
      }
      if (tools.includes("Skill") && role !== SKILL_ROLE) add(file, "skill-tool", `only ${SKILL_ROLE} has the Skill tool`);
      if (role === SKILL_ROLE && !tools.includes("Skill")) add(file, "skill-tool", `${SKILL_ROLE} needs the Skill tool`);
    } else if (file.startsWith("workflows/")) {
      const base = file.slice("workflows/".length, -3);
      const first = text.split("\n", 1)[0];
      const m = META.exec(first);
      if (!m) add(file, "meta", "the first line must be a pure-literal meta { name, description }");
      else {
        names.push([file, m[1]]);
        if (m[1] !== base) add(file, "meta", `meta name ${m[1]} differs from the file ${base}`);
      }
      names.push([file, base]);
      const calls = agentCalls(text);
      if (!calls.length) add(file, "agent-type", "no agent() call found");
      for (const c of calls) if (!/\bagentType\s*:/.test(c.args)) add(file, "agent-type", `an agent() call at offset ${c.at} has no agentType`);
      if (/\bmodel\s*:\s*['"`]/.test(text)) add(file, "workflow-model", "a workflow names a model literally; models come from the generated tier table only");
    } else add(file, "unknown", "not a skill, agent or workflow");
  }
  for (const [file, name] of names) if (HOST_BUNDLED.includes(name)) add(file, "bundled-name", `${name} is a host-bundled skill name: a bare /${name} would run the host's`);
  return out;
}
