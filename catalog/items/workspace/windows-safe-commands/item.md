---
name: windows-safe-commands
description: "Use when you need a terminal command for a Windows machine (PowerShell, cmd or Git Bash), or a command failed there with a syntax, quoting or path error. Gives forms that work when pasted."
---

# Windows-safe commands

Bash written from habit breaks in PowerShell, and the error usually reads like a faulty tool instead of the wrong shell.

## When to use

- You are about to hand over a command for a Windows machine.
- Your own shell tool runs on Windows. Find out which shell it is first.
- A pasted error points at dialect: `&&` rejected, `export` unknown, broken quoting, a path cut at a space.

## Not for

- Administering a Linux server over SSH. Those commands stay in the server's shell.

## Steps

1. Assume PowerShell. For anything else, label the block, for example "Run in Git Bash". For cmd, take the forms from the cmd section of the dialect table.
2. Keep each command on a single line, with no heredoc or trailing backslash. Several steps mean several fenced blocks.
3. Translate as follows:

| bash | PowerShell |
|---|---|
| `VAR=x cmd` or `export VAR=x` | `$env:VAR = 'x'; cmd` |
| `a && b` | unchanged in PowerShell 7; in 5.1 use the line under this table |
| `rm -rf build` | `Remove-Item -Recurse -Force build` |
| `mkdir -p a/b` | `New-Item -ItemType Directory -Force a/b` |
| `head -20 f` | `Get-Content f -TotalCount 20` |
| `which tool` | `(Get-Command tool).Source` |
| `2>/dev/null` | `2>$null` |
| `"~/x"` | `"$HOME\x"` |
| `touch f` | `New-Item -ItemType File f` (adding `-Force` wipes a file that already exists) |

In Windows PowerShell 5.1, `a && b` is written as:

```text
a; if ($?) { b }
```

| File | Read when: |
|---|---|
| references/dialect-table.md | the bash command is not in the table above, or the person uses cmd |

4. Double-quote paths that contain spaces, and also comma lists or arguments beginning with `-` or `@` that go to a native program.
5. Fill in real values. If a blank cannot be avoided, point it out before the block.
6. Do not translate Linux administration tools such as `apt` or `systemctl`: say to run them on the server or inside WSL.
7. Prefer a host name or SSH alias over a bare IP address when one exists.

### Traps in your own shell

- Git Bash turns an argument that starts with `/` into a Windows path before a container or remote tool receives it. Set `MSYS_NO_PATHCONV=1` for that one command. If a whole test run breaks right after a path edit, read one failure before counting them as separate bugs.
- Write files with an editor tool. Heredocs can eat backslashes.
- A virtual environment cannot be rebuilt while its interpreter is running. Stop that process first.
- Name the Python version for machine-learning work; wheels often lag behind the newest release.
- A scratch folder inside the user profile still inherits the profile's agent instructions. Put isolated experiments elsewhere.
- Switch the console to UTF-8 before printing non-ASCII, or correct data looks corrupted.
- Check which process owns a port, and its command line, before trusting its answers: an old server can fake a pass.
- A child program only sees its own `PATH`; a project-local binary is not on it by default.
- Save scripts meant for Linux with LF endings, or the interpreter line fails.

### Examples

- `NODE_ENV=production npm run build` becomes `$env:NODE_ENV = 'production'; npm run build`.
- `rm -rf dist && npm run build` becomes the single line below, so a missing folder is skipped and a failed delete stops the run.

```text
if (Test-Path dist) { Remove-Item -Recurse -Force dist -ErrorAction Stop }; npm run build
```

## Stops

- A command deletes, overwrites, ends a process or changes a system setting: show the exact target and get a yes first.
- You cannot tell which shell the person has: ask before handing over the command.

## Done means

- Each command is one line, names its shell if not PowerShell, and uses real values.
- A command you ran yourself was judged by its output, not only by the lack of an error.

## Failure modes

- Handing a multi-line bash block to someone who will paste it into PowerShell.
- Splitting a quoted remote command over two lines.
- Assuming your shell tool and the person's terminal are the same shell.
- Sending someone to WSL for a job PowerShell does in one line.
