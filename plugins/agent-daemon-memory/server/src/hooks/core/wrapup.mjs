// The wrap-up loop's two file-only rows (packs-2 P0.1a), moved from the dispatcher's cases unchanged (src/wrapup/hooks.mjs).

/** SessionEnd, the wrap-up marker: files only, well inside the host's budget. */
export async function sessionMark(ctx) {
  const { input, host, quietly, projectDir } = ctx;
  await quietly(async () => (await import("../../wrapup/hooks.mjs")).endStep({ input, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
}

/** PreCompact: a snapshot only; this step never blocks a compaction. */
export async function preCompact(ctx) {
  const { input, host, quietly, projectDir } = ctx;
  await quietly(async () => (await import("../../wrapup/hooks.mjs")).compactStep({ input, cwd: String(input?.cwd || projectDir(input, host) || process.cwd()), env: process.env }));
}
