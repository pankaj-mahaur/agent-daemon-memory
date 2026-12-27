---
name: agentic-engineering
description: "Use when handing work to an AI coding agent: how big each task is, when to start a fresh chat, which model is worth the cost, how to review and test its changes."
---
# Agentic engineering

The agent types; you answer for the result. Spend your effort on saying what is wanted and on proving that you got it.

## Before handing over

- Say what will be true when the work is finished, and which command or observation shows it.
- Run that check now, together with the tests that must keep passing, and keep the output to compare against.

## Cut the work

A piece is small enough when you could accept or throw away its change on its own, and name the one thing most likely to go wrong in it. If you cannot, cut again.

## Pick the model

Start with the cheapest model you trust for that kind of work and move up when its failure shows missing judgement rather than a missing fact. See <<item:model-tier-routing>>.

## Keep the chat useful

Carry a chat on while the next piece needs what was just learned. When the subject changes, write down what matters and open a new one.

## Read the change

Begin where a mistake would hurt: stored data, permissions, what callers or users see differently, what happens when a call fails, and how to undo the release. Leave layout to the formatter.

Read the tests as carefully as the code. A check made weaker so that it passes counts as a failure.

Ask for more proof than a quick look: each fixed or new behaviour gets a test that fails without the change.

## Make the code easy to work in

Agents do better where a module can be read by itself, its inputs and outputs are typed, its tests are repeatable and no rule lives only in someone's head.

## Learn from each task

Note the model used, the number of attempts, the time or cost and the outcome. A few weeks of notes show which habits pay off.
