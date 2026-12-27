---
name: agent-harness-triage
description: "Use when a coding assistant's shell commands, file edits or tool calls all error out, or a run stops silently. Diagnoses sign-in, version, sandbox, permissions and hooks, then the engine log."
---
# Agent harness triage

The harness is the program around the model: it signs in, runs commands, applies permissions and fires hooks. When it breaks, the agent's own explanation is a guess. Read what the program reports.

## When to use

- A run ends without doing the work: "command denied", "could not run the tests", or silence.
- Commands, file edits or tool calls all fail at once.
- Hooks, memory notes or connected tools stopped appearing, often after an upgrade or a move.

## Not for

- A bug in your application.
- A run that works but circles, drifts or burns tokens.
- Only proving that a hook or skill fires after an install.

## Steps

1. **Capture the raw error** before retrying: the exact line, the command, and stderr. Use the tool's verbose flag, warnings view or status command, because summaries often replace the engine's original text.
2. **Walk the ladder in this order.** Stop at the first layer that is wrong.
   - **Sign-in.** Which account or key is active, and is it accepted. A harness can keep a login separate from another install of the same engine.
   - **Version and install.** The running version against the one the harness expects. Find which binary actually starts.
   - **Sandbox and permissions.** Is the sandbox set up on this OS. With prompts turned off, a missing sandbox may show up as instant rejection rather than a question.
   - **Extensions.** Hooks trusted and pointing at files that still exist (a temporary or removed copy is a common cause), no step registered twice, tool servers started and bound to this folder.
3. **Reproduce small** in a new scratch repository, never your project: a probe prompt in a real project can be saved into its memory. Ask for one harmless command and its output, such as printing the runtime version.
4. **Split by result.** Probe works: the cause is in your project's config, rules or folder. Probe fails: it is the harness or machine. If one command works but another fails with a spawn or permission error, suspect the sandbox blocking child processes.
5. **Read the engine's own log** if the output still does not explain it. Open it read-only, filter to warnings and errors, newest first, and print only the tail of each message. It may be a text file or a local database.
6. **Change one thing**, rerun the same probe, and keep the before and after lines.

Traps by symptom:

| Symptom | Check |
|---|---|
| Every command denied on Windows | whether the shell it launches is a store-packaged app the sandbox cannot start |
| First action is very slow once | first-time sandbox setup; time the second one |
| "Hook script not found" on every call | hooks installed from a copy that is gone |
| Works for you, fails unattended | prompts have nobody to answer them |
| A usage or rate limit is reached | wait for the reset; do not retry in a loop |
| The account has no balance or credit left | the user tops up or switches account |
| Unknown or unavailable model id | read the provider's current model list; do not guess an id |
| Writes to the version-control or agent config folder are refused, others work | the sandbox protects it; ask for that one step only |
| Notes or hook records are missing with no visible error | read the hook log; treat the record as incomplete |

## Stops

- The fix would turn the sandbox off or widen permissions. Find the cause and leave the guard in place.
- A command changes accounts, trust, hooks or safety rules: give the user the exact command to run in their own terminal.
- The fix means editing or deleting the harness's state or rules files.
- Never print credential files, tokens or whole log rows.

## Done means

- The failing layer is named with the line that shows it.
- The same probe fails before the fix and passes after, or the report says it could not be reproduced.
- Anything left for the user is listed as a command with what it changes.

## Failure modes

- Retrying the full task to test a fix: slow, costly and it mixes causes.
- Testing in your normal install or home folder, so the probe changes the state you are diagnosing.
- Trusting the agent's account of why a command failed instead of the log.
