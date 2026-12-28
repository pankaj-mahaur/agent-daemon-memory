// The allow rules `setup --allow-wrapup` may add to the user's Claude Code settings (opt-in, 13 §5.2, O-5): the two
// wrap-up tools, so a wrap-up asked for in the user's own words doesn't stop for the host's permission question on its own tools.
// Nothing else is ever allowed here: the set is closed, and ad's ledger and uninstall only recognise these names.
// The typed /wrap-up command lists the tools in its own allowed-tools and needs none of this.

import { PRODUCT } from "../product.mjs";

const TOOLS = Object.freeze(["wrapup_brief", "wrapup_submit"]);
const plugin = (t) => `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__${t}`;
const plain = (t) => `mcp__${PRODUCT.mcpServerKey}__${t}`;

/** The two tools under each route's prefix (the plugin's, and a plain MCP server's). */
export const wrapupToolNames = () => TOOLS.flatMap((t) => [plugin(t), plain(t)]);

/** The rules to write for the route in use: the plugin's names when the plugin is the route, else the plain ones. */
export const wrapupAllowRules = ({ plugin: viaPlugin }) => TOOLS.map((t) => (viaPlugin ? plugin(t) : plain(t)));

/** Is this one of the rules above (the only ones ad's uninstall removes)? */
export const isWrapupAllowRule = (rule) => typeof rule === "string" && wrapupToolNames().includes(rule);
