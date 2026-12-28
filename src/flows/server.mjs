#!/usr/bin/env node
// The flows plugin's server entry; the plugin ships it as
// server/flows.mjs. Verbs:
//   context --host claude-code --project <dir> [--session <id>] [--preset <name>] [--override <word>]   read-only, the preset injection
//   guard                                                           PreToolUse hook (stdin payload)
//   post                                                            PostToolUse(+Failure) hook
//   state <sub> …                                                   run state, main thread only (state.mjs)
//   status --allow --project <dir>                                  the allow-rule paste block
//   apply <run-id> [--merge] [--unproved] | apply --undo <run-id>                scripts/flows-apply, main thread only
//   pointer-check --run <id> --root <dir>                           scripts/flows-pointer-check, read-only
// The host substitutes ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PROJECT_DIR} only in the command text
//, so everything arrives as arguments. `context` always exits 0 and prints only lines
// of context.mjs's grammar: an error is the line `flows-context: error <code>`, never a stack, so
// a preset never aborts on it and falls back to its own table. Each verb's module is imported on
// demand, so the guard's no-run path loads only guard.mjs (the latency budget). In the plugin,
// server/flows.mjs passes its own folder as serverDir (the plugin's manifest is next to it).

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

/** The values the CLI's `flows context` accepts for these flags (cli.mjs contextVerb), so the two parsers agree. */
const PRESET_RE = /^[a-z][a-z-]{0,30}$/;
// The real session id, when the host filled it in; an unfilled placeholder (`${...}`) or anything odd falls back to the folder's newest session.
const SESSION_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
// A one-word work-mode override: any short word is taken here, and the code decides if it applies (only a tightening mode does).
const OVERRIDE_RE = /^[A-Za-z][A-Za-z-]{0,19}$/;

/**
 * Parse argv; returns { verb, host, project, section, preset, session, override } or null when anything is off.
 * Every flag a rendered skill passes must be taken here: test/flows-skill-commands.test.mjs runs each one.
 */
export function parseArgs(argv) {
  const [verb, ...rest] = argv;
  if (verb !== "context") return null;
  const out = { verb, host: null, project: null, section: null, preset: null, session: null, override: null };
  const seen = new Set();
  for (let i = 0; i < rest.length; i += 2) {
    const [k, v] = [rest[i], rest[i + 1]];
    if (typeof v !== "string" || seen.has(k)) return null;
    seen.add(k);
    if (k === "--host") out.host = v;
    else if (k === "--project") out.project = v;
    else if (k === "--section") out.section = v;
    else if (k === "--preset") out.preset = PRESET_RE.test(v) ? v : null;
    else if (k === "--session") out.session = SESSION_RE.test(v) ? v : null;
    else if (k === "--override") out.override = OVERRIDE_RE.test(v) ? v.toLowerCase() : "invalid";
    else return null;
  }
  if (out.host !== "claude-code") return null;
  if (out.section !== null) return null; // no sections: prove is a typed alias 
  return out;
}

export async function main(argv = process.argv.slice(2), { write = (s) => process.stdout.write(s), cwd = process.cwd(), env = process.env, stdin = () => fs.readFileSync(0, "utf8"), serverDir = path.dirname(fileURLToPath(import.meta.url)) } = {}) {
  const verb = argv[0];
  if (verb === "guard" || verb === "post") {
    let raw = "";
    try {
      raw = stdin();
    } catch {}
    const g = await import("./guard.mjs");
    const out = verb === "guard" ? await g.guardMain(raw, { env }) : g.postMain(raw, { env });
    if (out) write(out);
    return 0;
  }
  if (verb === "state") {
    const { stateMain } = await import("./state.mjs");
    return stateMain(argv.slice(1), { write, env, cwd });
  }
  if (verb === "apply") {
    const { applyMain } = await import("./apply.mjs");
    return applyMain(argv.slice(1), { write, env });
  }
  if (verb === "pointer-check") {
    const { pointerCheckMain } = await import("./state.mjs");
    return pointerCheckMain(argv.slice(1), { write, env });
  }
  // F7: the critique preset's second opinion. The plugin carries no other vendor's code: it hands
  // the verb to the memory package's launcher (the npm CLI's `flows second-opinion run`), which
  // reads the user's setting. No launcher: say so; critique goes on (exit 0 either way).
  if (verb === "second-opinion" && argv[1] === "run") return secondOpinionVia(argv.slice(1), { write, env });
  if (verb === "status") {
    const { statusAllowMain } = await import("./paste-block.mjs");
    return statusAllowMain(argv.slice(1), { write, cwd });
  }
  const args = parseArgs(argv);
  if (!args) {
    write("flows-context: error bad-args\n");
    return 0;
  }
  // An empty ${CLAUDE_PROJECT_DIR} means the session's own folder.
  const project = path.resolve(cwd, args.project || ".");
  try {
    const { computeContext } = await import("./context.mjs");
    const { lines } = computeContext({ project, host: args.host, section: args.section, preset: args.preset, session: args.session, override: args.override, env, serverDir });
    write(lines.join("\n") + "\n");
  } catch {
    write("flows-context: error internal\n");
  }
  return 0;
}

async function secondOpinionVia(args, { write, env }) {
  const { adRoot } = await import("../ad-root.mjs");
  const launcher = path.join(adRoot({ env }), "memory", "launch", "run.mjs");
  if (!fs.existsSync(launcher)) {
    write("second opinion: skipped, the memory package's launcher isn't installed. critique continues without it.\n");
    return 0;
  }
  const { spawnResolved } = await import("../safe-spawn.mjs");
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnResolved({ cmd: process.execPath, prefix: [] }, [launcher, "flows", "second-opinion", ...args], { env, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      write("second opinion: skipped, the launcher didn't start. critique continues without it.\n");
      resolve(0);
      return;
    }
    // The runner's own budget is 180 s; past that and a margin, stop waiting.
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {}
      write("second opinion: skipped, it took too long. critique continues without it.\n");
      resolve(0);
    }, 240e3);
    child.stdout.on("data", (b) => write(b.toString("utf8")));
    child.on("error", () => {});
    child.on("close", () => {
      clearTimeout(timer);
      resolve(0);
    });
  });
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === self) main().then((c) => (process.exitCode = c));
