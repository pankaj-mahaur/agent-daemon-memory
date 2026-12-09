// tool.after's rows (packs-2 P0.1a), moved from the dispatcher's tool.after case unchanged. The runner has already matched the tool name.

/** CronCreate and ScheduleWakeup prompts come back later as if typed: remember them. */
export async function scheduledHashes(ctx) {
  const { input } = ctx;
  const { recordScheduled } = await import("../prompt-source.mjs");
  recordScheduled(input?.tool_input?.prompt, { session: input?.session_id ?? null, kind: "scheduled" });
}

/** The opt-in verify recorder: a test run's exit code and counts, never its output. Asks `pluginSkips` itself, after the cheap test. */
export async function verifyRecorder(ctx) {
  const { input, host, quietly, pluginSkips, projectDir } = ctx;
  await quietly(async () => {
    const R = await import("../../verify/recorder.mjs");
    if (R.isTestRun(input) && !(await pluginSkips(R.RECORDER_STEP, host))) await R.recordBash(input, { cwd: projectDir(input, host) || input?.cwd });
  });
}
