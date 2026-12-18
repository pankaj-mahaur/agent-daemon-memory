// What the user types for the map command on a host: the same forms memory-install/command-skills.mjs builds (invocation()), written here
// because that module is an installer module and the hook paths load this pack (the package's hook closure holds none).

import { PRODUCT } from "../../product.mjs";

/** The typed form on one host: Claude Code's slash form, or the other CLI host's `$skill` form. */
export const mapInvocation = (host) => (host === "codex" ? `$${PRODUCT.package}-map` : `/${PRODUCT.plugin}:map`);

/** Both forms, for text that does not know the host (a tool's answer). */
export const mapInvocations = () => `${mapInvocation("claude-code")} (Codex: ${mapInvocation("codex")})`;
