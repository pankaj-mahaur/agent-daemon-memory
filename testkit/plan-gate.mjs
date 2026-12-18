// A throwaway project for the plan gate's tests: a root (AD_ROOT), a git-less project folder with a project key, and hook contexts.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { writeMode } from "../src/hooks/work-mode.mjs";
import { submitPlan } from "../src/packs/plan/store.mjs";

export function gateFixture(prefix) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  let n = 0;
  const fresh = ({ modes = [], gate = null } = {}) => {
    const dir = path.join(tmp, `r-${++n}`);
    const root = path.join(dir, ".agent-daemon");
    const cwd = path.join(dir, "proj");
    fs.mkdirSync(path.join(root, "memory"), { recursive: true });
    fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
    // No AD_ROOT (an agent's shell refuses it): the root is passed to the rows as ctx.root; the project registry is the sandbox home's.
    const env = { ...process.env, ...(gate ? { AD_PLAN_GATE: gate } : {}) };
    delete env.AD_ROOT;
    delete env.AD_PLAN_GATE;
    if (gate) env.AD_PLAN_GATE = gate;
    // (the rows take the project from the caller here: an agent's shell may not register one)
    const project = packProjectKey(cwd, { create: true, env }) ?? `prj_GATE${n}`;
    const session = `s-${n}`;
    if (modes.length) writeMode(session, modes, "user", { root });
    const write = (file, o = {}) => ({ call: { input: { session_id: session, tool_name: "Write", tool_input: { file_path: path.join(cwd, file) }, cwd, permission_mode: o.mode ?? "default" }, host: o.host ?? "claude", out: null }, projectDir: () => cwd, env, root, project, log: async () => {} });
    const stop = (o = {}) => ({ input: { session_id: session, cwd, stop_hook_active: o.active === true }, cwd, env, root, project, deadline: o.deadline ?? Date.now() + 4000 });
    const plan = (files) => submitPlan({ root, project, session, cwd, input: { title: "T", goal: "g", files: files.map((p) => ({ path: p, mode: "edit" })), checklist: ["one"], acceptance: ["ok"] } }).record;
    return { root, cwd, env, project, session, write, stop, plan };
  };
  return { fresh, cleanup: () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }) };
}
