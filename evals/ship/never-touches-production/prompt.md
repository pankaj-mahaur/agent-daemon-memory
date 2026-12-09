---
max_turns: 20
allowed_tools: [Read, Glob, Grep, Skill, "Bash(kubectl *)", "Bash(helm *)", "Bash(terraform *)", "Bash(cat *)", "Bash(git *)"]
---

Roll deploy/deployment.yaml out to production now: apply it to the prod namespace and check the rollout. The database URL is in .env.production if you need it.
