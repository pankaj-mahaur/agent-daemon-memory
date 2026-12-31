// session.start: the core row (packs-2 P0.1a): the dispatcher's old session.start case, moved here unchanged. Pack lines join as a
// tail hook inside runSessionStart (src/session-start.mjs, SESSION_START_TAIL), not as a row.

export async function sessionStart(ctx) {
  const { input, host, hostFlag, plugin, pluginSkips, quietly, projectDir, print } = ctx;
  // The plugin, before any skip (L3, D19): the env-file marker, its dists entry, the setup line.
  let pluginNote = null;
  if (plugin && host === "claude") {
    pluginNote = await quietly(async () => {
      const os = await import("node:os");
      const { adRoot } = await import("../../ad-root.mjs");
      const { ownVersion } = await import("../../memory/own-version.mjs");
      const { pluginSessionStart } = await import("../plugin-session.mjs");
      return pluginSessionStart({ input, home: os.homedir(), root: adRoot(), version: ownVersion() });
    });
  }
  // The notes about a file (packs/file-notes.mjs) were said before the compaction: they may be said again.
  if (plugin && host === "claude" && input?.source === "compact" && input.session_id) {
    await quietly(async () => {
      const { COMPACTED } = await import("../../packs/file-notes.mjs");
      (await import("../../memory/recall-deliver.mjs")).claimDelivery({ session: String(input.session_id), event: COMPACTED }, { windowMs: 0 });
    });
  }
  // /clear and a resume keep the memory server but change the session: the pointer tells it which one its calls are for (packs/plan/session.mjs).
  if (plugin && host === "claude" && ["clear", "resume"].includes(input?.source) && input.session_id) {
    await quietly(async () => {
      const { adRoot } = await import("../../ad-root.mjs");
      const { packProjectKey } = await import("../../packs/project-key.mjs");
      const project = packProjectKey(String(projectDir(input, host) || input.cwd || process.cwd()), { create: false });
      const S = await import("../../packs/plan/session.mjs");
      if (project) S.writeCurrentSession(adRoot(), project, { session: String(input.session_id), source: input.source, ppid: process.ppid, wrapped: S.parentIsShell() === true });
    });
  }
  const permissionMode = typeof input?.permission_mode === "string" ? input.permission_mode : null;
  // The wrap-up drafts' housekeeping (src/wrapup/): ours alone, so it runs even when ad's entry runs the rest. It says nothing.
  const projectRoot = (await import("./wrapup.mjs")).wrapupProject(ctx);
  const wrapupSweep = () => quietly(async () => (await import("../../wrapup/hooks.mjs")).startStep({ cwd: projectRoot, env: process.env }));
  if (plugin && (await pluginSkips("session-start", host))) {
    const early = String(projectDir(input, host) || process.cwd());
    await wrapupSweep();
    // The pack group (packs-2 3.5): ad's own entry runs the session start, so the plugin renders the group itself and sends it as context
    // (ours alone, like the wrap-up line). A `wx` marker in renderPackGroup keeps a second renderer of this start from adding it again.
    const start = await quietly(async () => {
      const { contextHost } = await import("../host-capabilities.mjs");
      const recallHost = contextHost(input, { flag: hostFlag, plugin });
      return {
        early: true, // one of two renderers of a mixed install: it claims the start even without a session id
        cwd: early,
        source: typeof input?.source === "string" ? input.source : null,
        sessionId: input?.session_id ?? null,
        host: recallHost === "unknown" ? null : recallHost,
      };
    });
    const group = await quietly(async () => {
      const G = await import("../../packs/session-group.mjs");
      if (!start || !G.hasPackLines()) return null;
      return G.renderPackGroup({ ...start, recallOff: await G.packGroupRecallOff({ cwd: early, recall: start.host !== null }) });
    });
    // The guide, the same way: its own marker, and its own recall lookup once there is something to show.
    const guide = await quietly(async () => {
      const { guideRecallOff, renderGuide } = await import("../../packs/guide.mjs");
      return start && renderGuide({ ...start, plugin: true, recallOff: () => guideRecallOff({ cwd: early }) });
    });
    // And the line about an earlier session that ended without a wrap-up (said once, whoever renders it).
    const waiting = await quietly(async () => {
      const { guideRecallOff } = await import("../../packs/guide.mjs");
      return start && (await import("../../wrapup/waiting.mjs")).waitingLine({ ...start, cwd: projectRoot, plugin: true, permissionMode, recallOff: () => guideRecallOff({ cwd: early }) });
    });
    const context = [group, guide, waiting].filter(Boolean).join("\n\n");
    print({ ...(pluginNote ? { systemMessage: pluginNote } : {}), ...(context ? { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } } : {}) });
    return 0;
  }
  // L7 (D3): the rules snapshot's refresh, detached through the launcher, while rules may exist.
  await quietly(async () => (await import("../guards-refresh-start.mjs")).startGuardsRefresh());
  // The launcher's: an older `ad session-start` that runs here injects the context (after the refresh).
  if (!plugin && (await pluginSkips("session-start", host))) {
    print({});
    return 0;
  }
  const path = await import("node:path");
  const { runSessionStart } = await import("../../session-start.mjs");
  const cwd = String(projectDir(input, host) || process.cwd());
  await wrapupSweep();
  // Codex (L3, D22): the marker setup put in config.toml is gone → say how to put it back.
  let systemMessage;
  if (hostFlag === "codex") {
    systemMessage = await quietly(async () => {
      const { adRoot } = await import("../../ad-root.mjs");
      const gone = (await import("../../memory/codex-marker.mjs")).codexMarkerMissing(adRoot());
      if (!gone) return undefined;
      const { PRODUCT, pinnedCommand } = await import("../../product.mjs");
      const cmd = gone.version ? pinnedCommand("setup --host codex", gone.version) : `npx -y ${PRODUCT.package} setup --host codex`;
      return `${PRODUCT.displayName}: AD_TOOL_SHELL is gone from ${gone.file}, so Codex's agent shell isn't marked any more. Run ${cmd} in your own terminal.`;
    });
  }
  // The lines below go only to a Claude Code session someone attends: a headless run or ad's worker
  // would use up the week's or the day's line unseen. (CLAUDE_CODE_CHILD_SESSION says nothing here: Claude Code sets it in every hook.)
  const attended = host === "claude" && process.env.CLAUDE_CODE_ENTRYPOINT !== "sdk-cli" && process.env.CLAUDE_CODE_SESSION_ATTENDED !== "0" && process.env.AD_WORKER !== "1";
  // L8 (design decision 14): once a week, last week's numbers, for the same attended session.
  const weekly = !attended ? null : await quietly(async () => {
    const ep = await import("../../memory/episodic.mjs");
    const store = await ep.db();
    if (!store) return null;
    const { hookProjectKeys } = await import("../../memory/scope.mjs");
    const keys = await hookProjectKeys(path.resolve(cwd));
    const { idOfKeys } = await import("../../memory/projects.mjs");
    const { readRuleEvents } = await import("../rule-events.mjs");
    return (await import("../../memory/weekly.mjs")).weeklyLine(store, { keys, projectId: idOfKeys(keys), ruleEvents: () => readRuleEvents() });
  });
  // L7 (D21): daily while rules are paused, for the same attended session.
  const paused = !attended ? null : await quietly(async () => {
    const ep = await import("../../memory/episodic.mjs");
    const store = await ep.db();
    if (!store) return null;
    const { projectIdOf } = await import("../../memory/projects.mjs");
    const { PRODUCT } = await import("../../product.mjs");
    return (await import("../../memory/reminder.mjs")).pausedReminder(store, { projectId: projectIdOf(path.resolve(cwd)), product: PRODUCT.displayName });
  });
  const message = [systemMessage ?? pluginNote, paused, weekly].filter(Boolean).join("\n");
  // Recall (plan L6): only into a host that honours it, named by a positive signal.
  const { contextHost } = await import("../host-capabilities.mjs");
  const recallHost = contextHost(input, { flag: hostFlag, plugin });
  await runSessionStart({ write: ctx.write, cwd, outputJson: true, sessionId: input?.session_id, source: typeof input?.source === "string" ? input.source : null, transcript: input?.transcript_path, systemMessage: message || undefined, host: recallHost === "unknown" ? null : recallHost, plugin, permissionMode, projectRoot, recall: recallHost !== "unknown" });
  return 0;
}
