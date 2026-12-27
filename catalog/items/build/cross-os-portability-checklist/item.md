---
name: cross-os-portability-checklist
description: "Use when a team is on different systems, such as Mac and Windows, and things keep breaking, or scripts must behave the same on every developer machine and in CI. Lists what differs."
---
# Cross-OS portability checklist

Run the rows that fit your change on a second system (a CI matrix, or a container for Linux). A run on one system proves nothing about the others. In a container, clone or copy the repository inside it: do not test letter case or the executable bit on a folder mounted from the host.

## Paths

- **Symptom:** "file not found", or one argument arrives as two. **Cause:** unquoted spaces, or paths glued with a slash. **Check:** run from a folder with a space in its name. Join with the path library, use its function to make a file URL, and keep forward slashes in web URLs and globs.
- **Symptom:** a fixed home folder or drive letter is missing. **Check:** search for it; ask the runtime instead.
- **Symptom:** a file cannot be created on Windows. **Cause:** reserved names (`con`, `nul`, `aux`), characters such as a colon, or a very long path.

## Letter case

- **Symptom:** an import works locally and fails in CI. **Cause:** Linux file systems are case sensitive; default Windows and macOS ones are not. **Check:** build on Linux.
- A case-only rename needs two renames (through a temporary name) so version control records it. Two names that differ only in case cannot both exist on a default Windows or macOS checkout.

## Line endings

- **Symptom:** a shell script fails on its first line, or snapshots and string comparisons differ invisibly. **Cause:** carriage return plus line feed. **Check:** list the endings stored in the index (first command below) and run the script on Linux. Pin endings in the repository attributes file rather than fixing one checkout; split text on either ending. Files already tracked need renormalising after the attributes change; `line-endings-lf` has the full steps.

```text
git ls-files --eol
```

## Running scripts

- **Symptom:** "permission denied" on a script made on Windows. **Cause:** the executable bit is not carried. **Check:** set it in version control (command below), or call the interpreter explicitly.

```text
git update-index --chmod=+x <file>
```

- **Symptom:** a task runner script fails on one system. **Cause:** each uses a different shell: the classic Windows shell does not treat single quotes as quotes, inline environment variables differ, and so do remove and copy. **Check:** move anything non-trivial into a script in the project's own language.
- **Symptom:** starting a tool that is a command-file wrapper fails on Windows. **Check:** call the real program behind the wrapper directly (for example the runtime plus the tool's script file). If that is not possible, use a shell with fixed, trusted arguments only, because unescaped input allows command injection. Some runtimes refuse to start a command file without a shell, even by its full name.

## Processes and ports

- **Symptom:** "address in use", or worse, checks pass against an old build. **Cause:** stopping the parent left a child holding the port, seen mostly on Windows. **Check:** find the listener, confirm its command line is yours, then stop it, and confirm the new server answers as expected before trusting a result. If you did not start the holder, leave it and ask.

## Temp files and environment

- Use the runtime's temp folder (on Windows it can sit inside the user profile) and delete what you make.
- **Symptom:** delete or rename fails on Windows. **Cause:** the file is still open. Close it first.
- **Symptom:** one machine builds differently. **Cause:** a variable set by an editor or tool, or another runtime version. **Check:** compare environments, unset and retry, pin the version. Variable names ignore case on Windows only.

## Done means

Install, build and tests ran on a second system, and each relevant row was checked there or is reported as unchecked. With no second system available, say so instead of calling the change portable.
