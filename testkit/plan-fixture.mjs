// A throwaway plan store for the plan pack's tests: a root, a project folder with one file, and a submit helper.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { submitPlan } from "../src/packs/plan/store.mjs";

export function planFixture(prefix) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  let n = 0;
  const fresh = () => {
    const dir = path.join(tmp, `r-${++n}`);
    const root = path.join(dir, ".agent-daemon");
    const cwd = path.join(dir, "proj");
    fs.mkdirSync(path.join(root, "memory"), { recursive: true });
    fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "src", "a.mjs"), "x\n");
    return { root, cwd, project: "prj_REVIEW", session: "sess-1" };
  };
  const plan = (c, o = {}) => submitPlan({ root: c.root, project: c.project, session: c.session, cwd: c.cwd, input: { title: "Export", goal: "g", files: [{ path: "src/a.mjs", mode: "edit" }], checklist: ["one"], acceptance: ["ok"], ...o } }).record;
  const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
  return { tmp, fresh, plan, cleanup };
}
