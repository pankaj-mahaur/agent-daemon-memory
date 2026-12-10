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
  // The wrap-up queue's line (src/wrapup/): ours alone, so it is shown even when ad's entry runs the rest.
  const wrapupLine = async (cwd) => {
    const attended = host === "claude" && process.env.CLAUDE_CODE_ENTRYPOINT !== "sdk-cli" && process.env.CLAUDE_CODE_SESSION_ATTENDED !== "0" && process.env.AD_WORKER !== "1" && !process.env.CLAUDE_CODE_CHILD_SESSION;
    if (!attended) return null;
    return quietly(async () => {
      const { ownVersion } = await import("../../memory/own-version.mjs");
      return (await import("../../wrapup/hooks.mjs")).startLines({ input, cwd, env: process.env, version: ownVersion() });
    });
  };
  if (plugin && (await pluginSkips("session-start", host))) {
    const early = String(input?.cwd || projectDir(input, host) || process.cwd());
    const line = await wrapupLine(early);
    const both = [pluginNote, line].filter(Boolean).join("\n");
    // The pack group (packs-2 3.5): ad's own entry runs the session start, so the plugin renders the group itself and sends it as context
    // (ours alone, like the wrap-up line). A `wx` marker in renderPackGroup keeps a second renderer of this start from adding it again.
    const group = await quietly(async () => {
      const G = await import("../../packs/session-group.mjs");
      if (!G.hasPackLines()) return null;
      const { contextHost } = await import("../host-capabilities.mjs");
      const recallHost = contextHost(input, { flag: hostFlag, plugin });
      return G.renderPackGroup({
        early: true, // one of two renderers of a mixed install: it claims the start even without a session id
        cwd: early,
        source: typeof input?.source === "string" ? input.source : null,
        sessionId: input?.session_id ?? null,
        host: recallHost === "unknown" ? null : recallHost,
        recallOff: await G.packGroupRecallOff({ cwd: early, recall: recallHost !== "unknown" }),
      });
    });
    print({ ...(both ? { systemMessage: both } : {}), ...(group ? { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: group } } : {}) });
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
  const cwd = String(input?.cwd || projectDir(input, host) || process.cwd());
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
  // L5: new learnings from the user's prompts wait for review (daily, then weekly). Only a
  // Claude Code session someone attends: a headless run, ad's worker or a child session
  // would use up the day's reminder unseen.
  const attended = host === "claude" && process.env.CLAUDE_CODE_ENTRYPOINT !== "sdk-cli" && process.env.CLAUDE_CODE_SESSION_ATTENDED !== "0" && process.env.AD_WORKER !== "1" && !process.env.CLAUDE_CODE_CHILD_SESSION;
  const reminder = !attended ? null : await quietly(async () => {
    const ep = await import("../../memory/episodic.mjs");
    const store = await ep.db();
    if (!store) return null;
    const { slugCollides } = await import("../../memory/safety.mjs");
    if (slugCollides(store, ep.projectSlug(path.resolve(cwd)), path.resolve(cwd))) return null;
    const { projectIdOf } = await import("../../memory/projects.mjs");
    const { PRODUCT, pinnedCommand } = await import("../../product.mjs");
    const { ownVersion } = await import("../../memory/own-version.mjs");
    const v = ownVersion();
    const projectId = projectIdOf(path.resolve(cwd));
    return (await import("../../memory/reminder.mjs")).reviewReminder(store, { keys: [ep.projectSlug(path.resolve(cwd)), projectId].filter(Boolean), projectId, product: PRODUCT.displayName, review: v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review` });
  });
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
    const { adRoot } = await import("../../ad-root.mjs");
    const { readSwitch } = await import("../self-protect-switch.mjs");
    return (await import("../../memory/reminder.mjs")).pausedReminder(store, { projectId: projectIdOf(path.resolve(cwd)), product: PRODUCT.displayName, selfProtectOff: readSwitch({ root: adRoot() }).off });
  });
  // Self-protection switched off by the user (`protect off`): every session says so (no daily limit, nothing consumed).
  const spNote = await quietly(async () => {
    const { adRoot } = await import("../../ad-root.mjs");
    const { PRODUCT } = await import("../../product.mjs");
    return (await import("../self-protect-switch.mjs")).offNotice({ root: adRoot(), product: PRODUCT.displayName });
  });
  const message = [systemMessage ?? pluginNote, spNote, reminder, paused, weekly, await wrapupLine(cwd)].filter(Boolean).join("\n");
  // Recall (plan L6): only into a host that honours it, named by a positive signal.
  const { contextHost } = await import("../host-capabilities.mjs");
  const recallHost = contextHost(input, { flag: hostFlag, plugin });
  const review = await quietly(async () => {
    const { PRODUCT, pinnedCommand } = await import("../../product.mjs");
    const { ownVersion } = await import("../../memory/own-version.mjs");
    const v = ownVersion();
    return v ? pinnedCommand("review", v) : `npx -y ${PRODUCT.package} review`;
  });
  await runSessionStart({ write: ctx.write, cwd, outputJson: true, sessionId: input?.session_id, source: typeof input?.source === "string" ? input.source : null, transcript: input?.transcript_path, systemMessage: message || undefined, host: recallHost === "unknown" ? null : recallHost, recall: recallHost !== "unknown", review });
  return 0;
}
