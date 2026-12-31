// The wrap-up loop's two file-only rows (packs-2 P0.1a), moved from the dispatcher's cases unchanged (src/wrapup/hooks.mjs).

/** The project a session's wrap-up records belong to: the folder the host opened, as the memory server's, not one the agent has changed to since. */
export const wrapupProject = ({ input, host, projectDir }) => String(projectDir(input, host) || input?.cwd || process.cwd());

/** SessionEnd, the wrap-up marker: files only, well inside the host's budget. */
export async function sessionMark(ctx) {
  const { input, quietly } = ctx;
  await quietly(async () => (await import("../../wrapup/hooks.mjs")).endStep({ input, cwd: wrapupProject(ctx), env: process.env }));
}

/** PreCompact: a snapshot only; this step never blocks a compaction. */
export async function preCompact(ctx) {
  const { input, quietly } = ctx;
  await quietly(async () => (await import("../../wrapup/hooks.mjs")).compactStep({ input, cwd: wrapupProject(ctx), env: process.env }));
}
