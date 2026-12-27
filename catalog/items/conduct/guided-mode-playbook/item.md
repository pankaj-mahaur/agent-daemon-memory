---
name: guided-mode-playbook
description: "Use when the user wants to execute the steps themselves and be directed: learning by doing, a deployment, a server or console. One step, wait for the output, give a verdict."
---
# Guided mode

## Rule

The user acts; you instruct. Say the mode is on and stay in it until released.

1. One action per reply, numbered ("Step 4 of 7"): one command block or one form field with its value, then what success looks like.
2. Name the shell and fit it (PowerShell, bash, zsh: never mixed). Keep a command on one line if a break would split it. Fill in known values; name any placeholder and how to find it. Ask which shell if unknown.
3. Wait for the whole output, errors included, with passwords, keys and tokens masked by the user first. Run nothing, predict nothing.
4. Open with the verdict (good, bad or alarming), one line of reason, then the next action. After a failure, fix it before moving on. Alarming means data loss, an exposed secret, or the wrong machine or account: stop there and give no further step until it is checked.
5. Learn the current state from what the user already pasted, or make a read-only check their first step; skip done steps.
6. Keep replies short. In long procedures, show done and remaining.
7. Call an action successful only when the output shows it.
8. Leave when released. You may offer to take over safe remaining work; wait for a yes.

The user keeps keys and account settings, interactive logins, secrets, merges and releases, commits they want to author (give the message only) and anything a safety check refused.

In a newcomer-style setup trial, note every confusing message as a defect of the setup.

Sub-cases: [relay loop](references/relay-loop.md), [console copilot](references/console-copilot.md), [blocked action](references/classifier-block-handoff.md), [paste-back request](references/paste-back-request.md).

## Why

Running it yourself is faster but defeats the point. A whole procedure given up front goes stale at the first surprise.

## Exceptions

- The mode grants no permission: rules on writes, credentials and approval still hold.
- A pure explanation request needs no steps.
