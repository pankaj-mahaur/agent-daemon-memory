// Fixtures for the skill usage log tests (packs-2 E1): a temp ad root, a project folder the registry knows, skill folders, and the
// hook payloads the host sends (spike S2). Nothing here touches the real home: the root is an AD_ROOT inside a temp folder, which the
// test runner honours.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { projectIdOf } from "../src/memory/projects.mjs";
import { adRoot } from "../src/ad-root.mjs";

let n = 0;

export function skillFixture({ prefix = "ad-skl-" } = {}) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const home = path.join(tmp, "home");
  const project = path.join(tmp, `work-${++n}`, "app");
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(path.join(home, ".claude", "skills"), { recursive: true });
  // The root is whatever adRoot says for this env: the AD_ROOT below under a plain `node --test`, and the sandbox's own home folder inside
  // an agent's shell (where the override is ignored on purpose; ci:local's bwrap makes that folder a temp one). Either way a test asks
  // adRoot, never assumes.
  const env = { AD_ROOT: path.join(tmp, ".agent-daemon"), HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude"), CODEX_HOME: path.join(home, ".codex") };
  const root = adRoot({ env });
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  const projectKey = projectIdOf(project, { create: true, env });
  const skill = (name, description, { scope = "user", version, extra = "" } = {}) => {
    const dir = scope === "project" ? path.join(project, ".claude", "skills", name) : path.join(home, ".claude", "skills", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n${version ? `version: ${version}\n` : ""}${extra}---\n\n# ${name}\n\nBody text.\n`);
    return path.join(dir, "SKILL.md");
  };
  return { tmp, root, home, project, projectKey, env, skill, cleanup: () => {
    for (const rel of [["memory", "skill-usage", projectKey], ["state", "packs", "skill-index", `${projectKey}.json`], ["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"], ["state", "packs", "skill-log-active"], ["state", "packs", "skill-log-notice"]]) fs.rmSync(path.join(root, ...rel), { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
  } };
}

/** The session id a payload carries: unique per fixture, so tests sharing an ad root (an agent shell ignores AD_ROOT) never share a session. */
export const sid = (fx, session) => (session ? `${session}-${fx.projectKey}` : "");
const base = (fx, session) => ({ session_id: sid(fx, session), transcript_path: path.join(fx.tmp, "t.jsonl"), cwd: fx.project, prompt_id: `p-${sid(fx, session)}` });

/** The payloads Claude Code sends (spike S2). */
export const payloads = {
  skillTool: (fx, session, skill, promptId) => ({ ...base(fx, session), ...(promptId ? { prompt_id: promptId } : {}), hook_event_name: "PreToolUse", tool_name: "Skill", tool_input: { skill }, tool_use_id: "tu1" }),
  slash: (fx, session, name, args = "") => ({ ...base(fx, session), hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: name, command_args: args, command_source: "projectSettings" }),
  read: (fx, session, file) => ({ ...base(fx, session), hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: file } }),
  prompt: (fx, session, prompt, extra = {}) => ({ ...base(fx, session), hook_event_name: "UserPromptSubmit", prompt, ...extra }),
};

/** Every file under a folder, relative. */
export function walk(dir) {
  const out = [];
  const go = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) go(p);
      else out.push(p);
    }
  };
  try {
    go(dir);
  } catch {}
  return out;
}
