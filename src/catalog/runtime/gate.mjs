// The gate every catalog write passes, from a command or from the API: the user's own terminal,
// data of the running version, then the review token. It restates the flows gate on the same parts,
// because run-time catalog code never imports src/flows. The agent-shell marker alone is only a
// variable an agent can unset, so it is never the whole gate.
import { agentShell, realTTY, seam } from "../../memory/gate-env.mjs";
import { ownVersion } from "../../memory/own-version.mjs";
import { isReviewToken, reviewToken } from "../../memory/review-service.mjs";
import { command as commandLine } from "../../product.mjs";

/** Data of another version must never be written by this code. → the line to print, or null. */
export function versionRefusal(data, version = ownVersion()) {
  if (version && data?.version === version) return null;
  return `the catalog data (version ${data?.version ?? "unknown"}) and this program (version ${version ?? "unknown"}) differ: update the plugin and the package to one version. Nothing changed.`;
}

async function askLine(question) {
  const rl = (await import("node:readline")).createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => (rl.close(), resolve(a))));
}

/**
 * → null when the write may happen, else the one line to print. `command` is the verb as the user
 * would type it, `data` the opened catalog index. isTTY, ancestry and dialog count only under this
 * repo's own tests (memory/gate-env.mjs).
 * @param {{command: string, data: {version?: string}, env?: object, out?: Function, ask?: Function, isTTY?: Function, ancestry?: Function, dialog?: Function}} o
 */
export async function catalogGate({ command, data, env = process.env, out = (line) => console.log(line), ask = askLine, isTTY, ancestry, dialog }) {
  const terminal = seam(isTTY, realTTY);
  if (agentShell(env) || !terminal()) {
    const now = agentShell(env) ? "No install is needed to use an item: `catalog show <id> --part body` gives its text, so carry on with that. " : "";
    return `${now}catalog changes are made by you, in your own terminal: run \`${commandLine(command)}\` there. Nothing changed.`;
  }
  const differ = versionRefusal(data);
  if (differ) return differ;
  const got = await reviewToken({ ask, out, env, isTTY, ancestry, dialog });
  if (!got?.token || !isReviewToken(got.token)) return `this needs your own terminal (${got?.refused ?? "not your own terminal"}). Nothing changed.`;
  return null;
}
