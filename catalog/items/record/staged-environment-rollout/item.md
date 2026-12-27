---
name: staged-environment-rollout
description: "Use when a build moves one environment at a time, from your machine to a server or serverless host. Lessons on gates, late surprises and keeping the move cheap."
---
# Staged environment rollout lessons

For a build that starts on your machine and ends somewhere else. The order is local, then a rented server, then serverless: each step adds one new source of failure. Skip a stage you will never run.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Starting a build with several parts | Progress is unclear and a session cannot tell where to resume | Tasks are too large to finish or check in one go | Write phases of small checkbox steps in a plan file. Tick a step only after its check passed | A change you finish and check in one sitting |
| A phase is finished | A wrong choice surfaces two phases later | Nothing stopped to look before building on it | End each phase with a gate: what must run, who looks, and a clear go before the next | Steps that are cheap to undo and touch nothing later |
| The target is a serverless or GPU host | Each failure could be your code, the host or the hardware | Everything was built directly on the last stage | Finish and verify locally, then on a rented server, then serverless | The core depends on something only the target has: try that part there first |
| Choosing a model, library or interface locally | Moving up a stage turns into a rewrite | The choice runs only on your machine | Before choosing, check it runs on the last stage. Keep it behind one interface and put addresses in configuration. Note this in the plan | A throwaway prototype |
| The last stage is serverless | Files, sessions or queued jobs vanish between requests | State lived in process memory or on local disk | Keep state outside the process from the first stage, and measure start-up time with the real model early | A long-running server is the final target |
| You are given a stage order or a design and see a better one | The problem shows after the work is done | The doubt was not raised in time | Say it before building: the issue, your alternative and its cost. Then follow the decision | The difference is only taste |
| Cutting the work into chunks | Screens or layers look done but no feature works end to end | Work was split by layer | Default to vertical slices: one feature through data, service and screen, then the next | A visual design must be agreed first, or a shared base has to exist |
