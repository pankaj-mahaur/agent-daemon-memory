// `update`: brings memory that is already set up to this package's version. An agent may run it when its user asks for the
// update, so it only refreshes: the copy the launcher starts, and the entries and hooks ad wrote, on the hosts they are on.
// It asks nothing and takes no choice of the user's: it adds no host, changes no capture and no switch, never goes back to an
// older version, writes through no link, and makes no key. First installs, setup and uninstall stay the user's (cli.mjs).

import { currentDist, install, makeContext } from "./install.mjs";
import { claudePluginEnabled } from "./hosts.mjs";
import { readLedger } from "./ledger.mjs";
import { readLedger2 } from "./ledger2.mjs";
import { SETUP_HOSTS } from "./setup.mjs";
import { cmpVersion } from "../memory/launch/dists.mjs";
import { PRODUCT } from "../product.mjs";

const ALLOWED = new Set(["--dry-run", "--yes", "-y"]);

export async function update(opts = {}, args = []) {
  const ctx = opts.ctx ?? makeContext({ ...opts, ask: async () => "", updating: true });
  const { out } = ctx;
  const other = args.find((a) => !ALLOWED.has(a));
  if (other) {
    out(`update takes only --dry-run: it changes no choice of the user's (${other} is for install). Nothing changed.`);
    return 1;
  }
  if (opts.asAd || !ctx.viaLauncher) {
    out(`update is for the npm package: npx -y ${PRODUCT.package}@latest update. Here memory runs from ad's own files, so updating ad updates it. Nothing changed.`);
    return 1;
  }
  const entries = readLedger(ctx.root).hosts;
  // setup's own items; one with a source belongs to a pack or a plugin
  const items = readLedger2(ctx.root).items.filter((i) => !i.source);
  const hosts = [...new Set([...Object.keys(entries), ...items.map((i) => i.host)])];
  const installed = currentDist(ctx.root);
  if (!hosts.length || !installed) {
    out(`Memory isn't set up from the npm package here, so there is nothing to update. The first install is the user's: ${ctx.command("install")} in their terminal.`);
    return 1;
  }
  if (cmpVersion(installed, ctx.version) > 0) {
    out(`${PRODUCT.package} ${installed} is set up here, newer than this ${ctx.version}. Nothing changed.`);
    return 1;
  }
  const setupHosts = SETUP_HOSTS.filter((id) => items.some((i) => i.host === id));
  const code = await install({
    ...opts,
    ctx,
    verb: "update",
    yes: true,
    hosts,
    setupHosts,
    // Claude Code's hooks were written without the plugin: they are refreshed the same way.
    noPlugin: setupHosts.includes("claude-code") && !claudePluginEnabled(ctx.home, ctx.env),
    captureOf: Object.fromEntries(Object.entries(entries).map(([id, rec]) => [id, rec?.capture])),
  });
  if (!opts.dryRun && code !== 1) out(installed === ctx.version ? `${ctx.version} was already set up; its entries were checked.` : `Updated ${installed} to ${ctx.version}. Restart the hosts named above, or start a new session.`);
  return code;
}
