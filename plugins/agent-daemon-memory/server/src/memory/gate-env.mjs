// What the review gates read: the REAL process, never a caller's arguments. A gate refuses
// when either the env it was handed or this process's own env carries the agent-shell
// marker, and it reads the real terminal, the real ancestry probe and the real dialog.
// The only stand-ins are for this repo's own tests (see the markers below); the published
// package is built without them. No public API option turns them on.

const realEnv = () => process.env;

/** Is this process (or the env a caller passed) the agent's own shell? */
export const agentShell = (env) => realEnv().AD_TOOL_SHELL === "1" || env?.AD_TOOL_SHELL === "1";

/** The env a gate reads: the caller's (paths may differ), with the real agent-shell marker ORed in. */
export const gateEnv = (env) => (realEnv().AD_TOOL_SHELL === "1" ? { ...(env ?? {}), AD_TOOL_SHELL: "1" } : env ?? realEnv());

// The package build (scripts/build-memory-package.mjs) replaces everything between the two
// markers with `export const seamsOn = () => false;`: the published package has no stand-ins.
export const seamsOn = () => false;
export const testRunner = () => false;

/** The injected stand-in when tests may use one, else the real thing. */
export const seam = (injected, real) => (typeof injected === "function" && seamsOn() ? injected : real);

export const realTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

/**
 * Stand-ins this package's own tests set for the API's gated verbs (createMemory takes none
 * from its callers). Read only through seam(), so they count only under node's test runner.
 * @type {{isTTY?: () => boolean, ancestry?: Function, dialog?: Function}}
 */
export const testSeams = {};
