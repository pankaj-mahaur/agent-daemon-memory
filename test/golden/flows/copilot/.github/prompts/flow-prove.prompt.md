---
name: "flow-prove"
description: "Typed alias of the memory plugin's verify-change: check the change works and show the evidence. Type /flow-prove. (beta, untested on GitHub Copilot)"
agent: "agent"
---
> Beta, untested on GitHub Copilot: no run in a real GitHub Copilot has checked this yet.

# /flow-prove

A typed alias of the memory plugin's `verify-change` skill, with no router of its own: verification has one surface, the verify engine.

If `verify-change` is available (the memory plugin, as the Skill `agent-daemon-memory:verify-change`), invoke it and stop here. It plans the checks, runs them with the engine (the user's own `verify-run` runs the full plan) and reports the verdict.

Without it, if the memory server's `verify_run` tool is there, call it with budget `agent` and cwd = the project folder (or the run's workspace) and report its verdict word. Otherwise say that verification was not run, and name what you would run: pick the cheapest check (the narrowest test, a type check, a build), run it, and show the command, its exit code and the lines that matter, as plain commands without verify evidence.

Only the verdict `pass` is a pass. `incomplete`, `counts-unknown`, `not-run`, `nothing`, `no-tests` and `fail` are reported as they are. If a check fails, or none could run, say so plainly; never claim done without evidence.
