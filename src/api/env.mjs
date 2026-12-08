// The environment a child entry (hook, MCP server) runs with: the caller's, with its state root and home.

export function childEnv({ env, root, home } = {}) {
  const out = { ...(env ?? process.env) };
  // A caller's env never drops the agent-shell marker this process carries.
  if (process.env.AD_TOOL_SHELL === "1") out.AD_TOOL_SHELL = "1";
  if (root) out.AD_ROOT = root;
  if (home) {
    out.HOME = home;
    out.USERPROFILE = home;
  }
  return out;
}
