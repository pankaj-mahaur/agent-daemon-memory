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

export function notRunText(commands, { root }) {
  const where = (c) => (c.dir && c.dir !== path.resolve(root) ? `   (in ${path.relative(root, c.dir).split(path.sep).join("/")})` : "");
  return [
    "Ran nothing: these commands run the repo's own code, and a tool call does not start it. Run these in your own shell and report their real result:",
    ...commands.map((c) => `  ${c.shown}${where(c)}`),
    `Or all of them in one call, with the result recorded for verify_status: ${productCommand("verify run")} --cwd ${JSON.stringify(path.resolve(root))}`,
    "If your shell may not run one, say it was not run and go on; there is nothing to ask the user. This is not a pass.",
  ].join("\n");
}
