---
name: history-sources-guide
description: "Use when you need the raw data of past coding-agent sessions: which files and folders hold transcripts and logs, how long they are kept and what cannot be read."
---
# Where session history lives

Read when: you are about to count or study past sessions.

All facts below were checked on 2026-12-25. Look at the machine before relying on any path.

## Claude Code

- Transcripts are plain text in the `projects/` folder of the `.claude` directory in the user's home.
- Kept 30 days by default, for sessions not started or last continued in Claude Desktop or Cowork. The `cleanupPeriodDays` setting changes that; the minimum is 1, and 0 is rejected.
- From v2.1.248, sessions started or last continued in Desktop or Cowork are kept at any age unless `desktopSessionCleanupPeriodDays` is set. Exceptions include managed settings that set `cleanupPeriodDays`, which then applies to them too.
- Look at the oldest file dates before you say anything is gone.
- Subagent transcripts sit under `projects/<project>/<session>/subagents/` and are removed with their parent session.

Show the user the current retention value. Never change it yourself: lowering it deletes history, raising it is their privacy choice.

## Other command-line agents

The bundled reader also covers a second command-line host, whose session folder that host's own documentation gives.

## Claude Desktop

For third-party deployments, the documented data folder is `Claude-3p` under the system's application data directory. In it, `local-agent-mode-sessions/` holds Claude tab history and `claude-code-sessions/` holds Code session records. Code transcripts are in the same `projects/` folder as above.

For any other desktop install, no layout is cited here. Report the store as **not read** and do not guess a path.

## claude.ai chats

No local file to read. The user can export: Settings, then Privacy, then Export data, on the web or desktop app, not the mobile apps. The emailed link expires after 24 hours. Team and Enterprise members need their organisation to allow it.

## What the bundled history reader covers

The read-only history reader in this plugin:

- reads Claude Code session files and the second host's, for the current project by default;
- skips subagent sessions;
- counts compressed session files without reading them when the runtime has no zstd support;
- reads no desktop app store and no web chat.

## State the coverage

Start every report with a line like this, using real numbers:

```text
Read: N sessions, DATE to DATE, hosts X. Not read: M compressed, desktop app, web chats.
Oldest file: DATE. Anything earlier: gone or unknown.
```

The costly mistake is calling a habit "new" or "rare" when the window is only a recent stretch.

## Sources

```print
https://code.claude.com/docs/en/data-usage
https://code.claude.com/docs/en/claude-directory
https://support.claude.com/en/articles/9450526-export-your-claude-data
```
