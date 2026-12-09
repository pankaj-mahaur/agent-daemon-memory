---
name: "flow-prove"
description: "Typed alias: run the cheapest check that shows the change works, and show the output. Type /flow-prove. (beta, untested on GitHub Copilot)"
agent: "agent"
---
> Beta, untested on GitHub Copilot: no run in a real GitHub Copilot has checked this yet.

# /flow-prove

A typed alias for checking your work, nothing that starts on its own. If a verification skill from the memory plugin is installed, use it instead and stop here.

Otherwise: pick the cheapest check that shows the change works (the narrowest test, a type check, a build, one command against the running thing). Run it and show the command, its exit code and the lines that matter. If it fails, say so plainly; never claim done without it. If no check can run, say what you would run and why it couldn't.
