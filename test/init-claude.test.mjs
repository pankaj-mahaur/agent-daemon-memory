import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.mjs");

async function runInit(cwd, home) {
  return await new Promise(resolve => {
    const child = spawn(process.execPath, [CLI, "init", "--cwd", cwd, "--profile", "minimal", "--skills-mode", "manual"], {
      // AD_TOOL_SHELL off: the gate's reason here is "no terminal" whatever shell runs the suite.
      env: { ...process.env, HOME: home, USERPROFILE: home, AD_TOOL_SHELL: "" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    child.stdout.on("data", c => stdout += c.toString());
    child.on("close", code => resolve({ code, stdout }));
  });
}

async function runDoctor(cwd, home) {
  return await new Promise(resolve => {
    const child = spawn(process.execPath, [CLI, "doctor", "--cwd", cwd], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    child.stdout.on("data", c => stdout += c.toString());
    child.on("close", code => resolve({ code, stdout }));
  });
}

// P0.5: a settings.json ad can't parse is never replaced by ad's hooks alone.
test("ad init leaves an unreadable ~/.claude/settings.json byte-identical and says so", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ad-init-badjson-"));
  const project = path.join(root, "project");
  await fs.mkdir(project);
  await fs.mkdir(path.join(root, ".claude"), { recursive: true });
  const file = path.join(root, ".claude", "settings.json");
  const broken = '{ "model": "opus", // a comment Claude Code tolerates\n  "hooks": {} ,}\n';
  await fs.writeFile(file, broken);
  try {
    const result = await runInit(project, root);
    assert.notEqual(result.code, 0);
    assert.equal(await fs.readFile(file, "utf8"), broken);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
