// Which of a plan's commands run the repo's own code, and what a tool call says instead of running them.
//
// `npm test` runs whatever package.json says, under the user's account. An agent's shell is where the host asks its
// own permission for such a command; a tool call would pass around that. So the verify tools never start one: they
// answer `not-run` with the exact commands, and the agent runs them in its own shell (or, when the host doesn't let
// it, says so and goes on). `verify run` typed in a shell runs them all and keeps the engine's record, which
// verify_status and a flows run read: that is a shell too, and the answer names it next to the exact commands.
//
//   repoCommands(plan)   [{ shown, dir }]  the commands that run the repo's own code, once each
//   notRunText(commands, { root })         the tool's answer

import path from "node:path";
import { command as productCommand } from "../product.mjs";
import { scrubCommand } from "./evidence.mjs";

// Parse-only checks run none of the repo's code.
const parseOnly = (c) => (c.tool === "node" && c.args[0] === "--check") || (c.tool === "python" && c.args[0] === "-m" && c.args[1] === "py_compile");

export function repoCommands(plan) {
  const out = new Map();
  for (const t of plan?.techniques ?? []) {
    for (const c of t.commands ?? []) {
      if (parseOnly(c)) continue;
      const row = { shown: scrubCommand([c.tool, ...c.args]), dir: t.cwd ? path.resolve(t.cwd) : null };
      out.set(`${row.dir ?? ""}\0${row.shown}`, row);
    }
  }
  return [...out.values()];
}

// Inside double quotes these mean themselves in bash, zsh, PowerShell and cmd alike: no $, backtick, quote, %, ! or backslash.
const PLAIN_PATH = /^[\p{L}\p{N} _@+=:,./()~'-]+$/u;

/**
 * The one command that runs the plan and keeps the record: → { line, here }. The folder is in it only when its name is plain;
 * any other name could be read by the shell that gets the line, so then the line has no path and is run in the folder (here: true).
 */
export function runCommand(root, { platform = process.platform } = {}) {
  const dir = platform === "win32" ? path.win32.resolve(root).replaceAll("\\", "/") : path.posix.resolve(root);
  const plain = PLAIN_PATH.test(dir);
  return { line: `${productCommand("verify run")}${plain ? ` --cwd "${dir}"` : ""}`, here: !plain };
}

export function notRunText(commands, { root, platform = process.platform }) {
  const all = runCommand(root, { platform });
  const where = (c) => (c.dir && c.dir !== path.resolve(root) ? `   (in ${path.relative(root, c.dir).split(path.sep).join("/")})` : "");
  return [
    "Ran nothing: these commands run the repo's own code, and a tool call does not start it. Run these in your own shell and report their real result:",
    ...commands.map((c) => `  ${c.shown}${where(c)}`),
    `Or all of them in one call, with the result recorded for verify_status${all.here ? " (run it in that folder)" : ""}: ${all.line}`,
    "If your shell may not run one, say it was not run and go on; there is nothing to ask the user. This is not a pass.",
  ].join("\n");
}
