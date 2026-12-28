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

/**
 * → null when the write may happen, else the one line to print. `command` is the verb as the user
 * would type it, `data` the opened catalog index. isTTY and ancestry count only under this
 * repo's own tests (memory/gate-env.mjs).
 * @param {{command: string, data: {version?: string}, env?: object, isTTY?: Function, ancestry?: Function}} o
 */
export async function catalogGate({ command, data, env = process.env, isTTY, ancestry }) {
  const terminal = seam(isTTY, realTTY);
  if (agentShell(env) || !terminal()) {
    const now = agentShell(env) ? " No install is needed to use an item: `catalog show <id> --part body` gives its text." : "";
    return `catalog changes are made by you, in your own terminal: run \`${commandLine(command)}\` there.${now} Nothing changed; carry on without it.`;
  }
  const differ = versionRefusal(data);
  if (differ) return differ;
  const got = await reviewToken({ env, isTTY, ancestry });
  if (!got?.token || !isReviewToken(got.token)) return got?.refused ?? "this needs your own terminal. Nothing changed.";
  return null;
}
