// The environment a child entry (hook, MCP server) runs with: the caller's, with its state root and home.

export function childEnv({ env, root, home } = {}) {
  const out = { ...(env ?? process.env) };
  if (root) out.AD_ROOT = root;
  if (home) {
    out.HOME = home;
    out.USERPROFILE = home;
  }
  return out;
}
