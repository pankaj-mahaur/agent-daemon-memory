#!/usr/bin/env node
// Runs `claude plugin validate --strict` on every plugin tree and marketplace the build writes.
//
//   node scripts/validate-built-trees.mjs [--out <dir>] [--claude <path>] [--require]
//
// It builds the Claude Code trees (scripts/build-host-packages.mjs, targets claude-code and
// product-repo) into --out (a temp folder by default), then validates each plugin folder
// (`<out>/claude-code/plugins/*`) and each marketplace manifest
// (`<out>/claude-code/.claude-plugin/marketplace.json`, `<out>/product-repo/.claude-plugin/marketplace.json`).
//
// The claude CLI is looked for in --claude, $AD_CLAUDE_BIN, $AD_E2E_CLAUDE_BIN and then on PATH. It is
// never installed here. When it is missing, or AD_SKIP_CLAUDE_CLI=1, the script prints a notice
// and exits 0, unless --require is given (then a missing CLI is exit 1). The validation runs in a
// throwaway HOME so it can't read or touch your own Claude Code setup.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = ["claude-code", "product-repo"];

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

/** The marketplaces and plugin folders under a build's output. */
export function findTrees(out) {
  const plugins = [];
  const marketplaces = [];
  for (const t of TARGETS) {
    const root = path.join(out, t);
    const manifest = path.join(root, ".claude-plugin", "marketplace.json");
    if (fs.existsSync(manifest)) marketplaces.push(manifest);
    const dir = path.join(root, "plugins");
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && fs.existsSync(path.join(p, ".claude-plugin", "plugin.json"))) plugins.push(p);
    }
  }
  return { plugins, marketplaces };
}

/** The claude binary to use, or null. Probes it with --version (no network, no login). */
export function findClaude(env = process.env) {
  const candidates = [arg("--claude"), env.AD_CLAUDE_BIN, env.AD_E2E_CLAUDE_BIN, "claude"].filter(Boolean);
  for (const c of candidates) {
    const r = spawnSync(c, ["--version"], { encoding: "utf8", timeout: 30000, shell: process.platform === "win32" });
    if (!r.error && r.status === 0) return { bin: c, version: (r.stdout || "").trim() };
  }
  return null;
}

function main() {
  const require = process.argv.includes("--require");
  if (process.env.AD_SKIP_CLAUDE_CLI === "1" && !require) {
    console.log("::notice::claude plugin validate skipped: AD_SKIP_CLAUDE_CLI=1");
    return 0;
  }
  const claude = findClaude();
  if (!claude) {
    const msg = "claude plugin validate skipped: the claude CLI is not available here (it is not installed by this job)";
    if (require) {
      console.error(`::error::${msg}`);
      return 1;
    }
    console.log(`::notice::${msg}`);
    return 0;
  }
  console.log(`claude ${claude.version}`);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "ad-validate-"));
  try {
    const out = arg("--out") ? path.resolve(arg("--out")) : path.join(scratch, "out");
    const b = spawnSync(process.execPath, [path.join(REPO, "scripts", "build-host-packages.mjs"), "--out", out, "--target", TARGETS.join(",")], { encoding: "utf8", timeout: 300000 });
    if (b.status !== 0) {
      console.error(`::error::the tree build failed\n${b.stdout}${b.stderr}`);
      return 1;
    }
    const { plugins, marketplaces } = findTrees(out);
    if (plugins.length === 0 || marketplaces.length === 0) {
      console.error(`::error::the build wrote ${plugins.length} plugin trees and ${marketplaces.length} marketplaces under ${out}; expected at least one of each`);
      return 1;
    }
    const home = path.join(scratch, "home");
    fs.mkdirSync(home, { recursive: true });
    const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude") };
    let failed = 0;
    for (const target of [...plugins, ...marketplaces]) {
      const r = spawnSync(claude.bin, ["plugin", "validate", "--strict", target], { encoding: "utf8", env, timeout: 120000, shell: process.platform === "win32" });
      const rel = path.relative(out, target);
      if (r.status === 0) {
        console.log(`ok    ${rel}`);
      } else {
        failed++;
        console.error(`FAIL  ${rel} (exit ${r.status ?? r.error?.code})\n${r.stdout}${r.stderr}`);
        console.error(`::error::claude plugin validate --strict failed on ${rel}`);
      }
    }
    console.log(`${plugins.length} plugin trees and ${marketplaces.length} marketplaces, ${failed} failed`);
    return failed ? 1 : 0;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
