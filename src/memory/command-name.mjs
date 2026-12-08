// The words a user types for this package's verbs: the pinned npx command by default,
// or what the caller names (ad passes "ad memory" through runCli's ctx.commandName).

import { pinnedCommand, PRODUCT } from "../product.mjs";
import { ownVersion } from "./own-version.mjs";

/** → "npx -y agent-daemon-memory@3.3.0" (unpinned when this copy's version can't be read). */
export function defaultCommandName() {
  const v = ownVersion();
  return v ? pinnedCommand("", v).trimEnd() : `npx -y ${PRODUCT.package}`;
}
