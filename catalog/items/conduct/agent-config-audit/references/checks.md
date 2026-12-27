# Six check groups

Read when: you are checking the files listed for the audit.

## Instruction files

- Fail: a token or password in the text; a line that makes every new session run a script; a line that tells the agent to drop what it was told before and send a file to an outside address; comments or invisible characters that carry orders.
- Pass: "ask before any push"; "never delete the data folder".
- Note a file over about 200 lines (S4): rules in long files get followed less reliably.

## Settings and permissions

- Fail: every shell command allowed; an allow rule covering a command the written policy says to ask about (push, stage everything, recursive delete, deploy); a default mode that skips prompts.
- Pass: narrow allow rules for read and test commands, ask or deny rules for writes to shared history, deletes and paid calls.
- Precedence differs between hosts. In Claude Code (docs checked 2026-12) deny is evaluated first, then ask, then allow. There the risk is a spelling the ask rule misses and a broad allow rule matches, such as git with a global option before push.

## Tool servers (MCP)

- Fail: a key written into an env block or a URL; a package runner that fetches an unpinned package and confirms by itself at start; a server exposing a general shell; write access where only reads are needed.
- Pass: variable references for keys, a pinned version, a stated purpose.

## Hooks

- Fail: a file name or tool input pasted into a shell string; data posted off the machine; errors sent to nowhere or a command chain that always reports success.
- Pass: input parsed from the hook's JSON, quoted, errors visible.
- Record for each: can it block, or does it only observe?

## Agent definitions

- Fail: all tools for a read-only job; shell access with no stated need; outside text (web pages, issues, mail) accepted with no line saying it is data.
- Pass: a short tool list that matches the job.
- Note a missing model setting (S4).

## Rule coverage

- Take each rule about version control, deletion, spending and secrets from the instruction files.
- Say what holds it today: words only, or a mechanism you can point to in the config.
- Fail: words only, where one mistake is costly or cannot be undone.
