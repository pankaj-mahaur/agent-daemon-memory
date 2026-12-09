// `npm test`: node --test inside a sandbox that keeps the run off the developer's real home (see
// scripts/real-home-sandbox.mjs): a fresh temp HOME/XDG/CLAUDE_CONFIG_DIR and the other host's config home always, and on Linux with
// bwrap the real ~/.agent-daemon, ~/.claude, ... are replaced by temp folders too.
// Extra arguments go to node --test; test files named in them make it a scoped run.
// --allow-real-home: run a full suite without the sandbox (no bwrap).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suiteHomeEnv } from "../testkit/child-env.mjs";
import { NEEDS_REAL_UID, decideMode, discoverTests, makeSandbox } from "./real-home-sandbox.mjs";

export function suiteRun(argv = [], { cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..") } = {}) {
  const allowRealHome = argv.includes("--allow-real-home");
  const args = argv.filter((a) => a !== "--allow-real-home");
  const partial = args.some((a) => /\.test\.mjs$/.test(a) || /(^|[\\/])test[\\/]/.test(a));
  const d = decideMode({ partial, allowRealHome });
  if (d.note) console.error(`npm test: ${d.note}`);
  if (d.mode === "refuse") return 2;
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-suite-home-")));
  const sb = d.mode === "sandbox" ? makeSandbox() : null;
  const go = (prefix, files, keepHome) => spawnSync(prefix[0] ?? process.execPath, [...prefix.slice(1), ...(prefix.length ? [process.execPath] : []), "--test", ...files], { cwd, env: keepHome === null ? process.env : suiteHomeEnv({ home, keepHome }), stdio: "inherit" }).status ?? 1;
  try {
    if (!sb) return go([], args, false);
    // Whole suite: everything in the sandbox, except the files that need root-owned binaries (see NEEDS_REAL_UID).
    const files = args.length ? args : discoverTests(cwd);
    if (args.length && !args.every((f) => /\.m?js$/.test(f))) return go(sb.prefix, args, true); // flags or globs: no split
    const norm = (f) => f.split(path.sep).join("/").replace(/^\.\//, "");
    const outsideFiles = files.filter((f) => NEEDS_REAL_UID.includes(norm(f)));
    const insideFiles = files.filter((f) => !NEEDS_REAL_UID.includes(norm(f)));
    const inside = insideFiles.length ? go(sb.prefix, insideFiles, true) : 0;
    if (!outsideFiles.length) return inside;
    console.error(`npm test: ${outsideFiles.length} file(s) that need root-owned binaries run outside the mount sandbox, with your own environment (they set their own HOME per child)`);
    return inside || go([], outsideFiles, null);
  } finally {
    sb?.cleanup();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(suiteRun(process.argv.slice(2)));
