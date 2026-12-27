---
name: model-tier-routing
description: "Use when choosing which model or effort level a task or subagent gets, when to escalate, and what to fall back to when a model is rate limited or down."
---
# Model tier routing

## Before picking

Write down the check that shows the step worked: one for the new behaviour, one that nothing else broke. Run both before the change to get a baseline.

Before handing work to one agent, try to write its brief: what it is given, what it must hand back, and how you will tell a good result from a bad one. If you cannot write that, settle the open question or cut the work smaller first. A stronger model does not make up for a badly cut task.

## Tiers by task

Choose by how hard a wrong answer is to notice and how much it would cost.

| Tier | Choose it when |
|---|---|
| deep | the cause or the design is still unknown, or a mistake would spread across parts of the system |
| balanced | the goal is clear but the way there takes judgement |
| fast | the steps are spelled out and a wrong result shows at once |

Read the host's tier settings or its model and effort setting first, and map these rows to the names found there.

## Moving up and recording

Before paying for a stronger tier, rule out a thin brief, absent information and a failing tool. If the reasoning itself fell short, try one step higher; if that does not work either, stop and ask. Reset any effort setting you raised.

Note in the run log the project already keeps which tier each unit ran on, whether it passed and what it took to get there. Compare tiers by what a finished, passing result costs, and look for failures that recur.

Let the next piece of work decide whether to stay in a session. Stay when it depends on what has already been read here; start clean when a short written handoff carries all it needs. Before shortening the context, save the facts you will still use.

## Fallback order

- Ask the price before accepting a model, above all one called free.
- Write the chain: first choice, then what takes over when it fails, is rate limited or runs out. Give each step a timeout and a retry limit.
- Try a new first choice on a small batch and read the output, then a larger sample, comparing quality as well as speed and price. Then settle the choice and write it down.
- Smoke test a new provider or key before relying on it.
- Never swap silently. Say what cannot be used, why and what would replace it, before using it. A model or tool that the project has fixed on stays unless the person agrees. Following the agreed chain is fine: record each fallback in the report. Any other model needs a yes from the person first.
- Remove the setup of candidates that are not in the chain, so no later run picks one by accident. Remove only what this trial added, and before deleting keys or shared settings, list them and wait for a yes.

## Reviewing lower-tier output

A passing check covers only what it asks. Before accepting a result, list what the change touches that no check looks at, and what a mistake there would cost. Read the costly places yourself or give them to a stronger tier. Leave style to the formatter.

## Tier profiles

| Profile | Spread |
|---|---|
| cheap-wide | search, research and analysis on fast; combining and judging on deep |
| second-family | where several models answer or check, take one of them from another model family; if the host has none, use a stronger judge and note that |
| overnight | workers on a low budget, a deep-tier evaluator, at most one step to a stronger tier |

If the host cannot set a model per role, the whole run uses one tier.
