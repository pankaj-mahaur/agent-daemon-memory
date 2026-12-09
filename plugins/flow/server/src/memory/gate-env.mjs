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
// @test-seams-begin
// In this repo they need node's test runner AND a test file that armed them in-process
// (test/arm-seams.mjs): the environment alone never turns them on.
let armed = false;

/** Test-only: allow stand-ins in this process. Refused outside node's test runner. */
export const armTestSeams = () => {
  if (!realEnv().NODE_TEST_CONTEXT || realEnv().AD_TOOL_SHELL === "1") throw new Error("test seams need node --test");
  armed = true;
};

/** Are test stand-ins allowed in this process? */
export const seamsOn = () => armed && Boolean(realEnv().NODE_TEST_CONTEXT) && realEnv().AD_TOOL_SHELL !== "1";

/** Is this process node's test runner (this repo's own tests)? The published package says no: ad-root.mjs's AD_ROOT rule has a test escape for it only. */
export const testRunner = () => Boolean(realEnv().NODE_TEST_CONTEXT) && realEnv().AD_TOOL_SHELL !== "1";
// @test-seams-end

/** The injected stand-in when tests may use one, else the real thing. */
export const seam = (injected, real) => (typeof injected === "function" && seamsOn() ? injected : real);

export const realTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

/**
 * Stand-ins this package's own tests set for the API's gated verbs (createMemory takes none
 * from its callers). Read only through seam(), so they count only under node's test runner.
 * @type {{isTTY?: () => boolean, ancestry?: Function, dialog?: Function}}
 */
export const testSeams = {};
