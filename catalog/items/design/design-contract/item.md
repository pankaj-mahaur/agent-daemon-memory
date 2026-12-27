---
name: design-contract
description: "Use when you want a project's design guidelines written down from its own code, so every new screen matches: colours, fonts, tokens, which source wins, hard rules, known traps and a done checklist."
---
# Design rules for a project's UI

The shape comes from here; every value comes from the project. Never copy values from another project.

## Fill in

1. Find an existing contract or design document first and extend it.
2. Read [detect and fill](references/detect-and-fill.md) and take values from the project's files. A value you cannot find stays "Fill in".
3. Ask three things: {stance} (match, extend or redesign), {protected paths}, and {forbidden claims} (regulated or banned statements).
4. Keep only the sections this project needs; all are optional. Cap the filled file at 8000 characters.
5. In the skeleton: {project} is the name, {token file} the single token source, {rule} one imperative sentence, {command, lint, or "judgement"} its check, {one line} a short why or check, {trap} a failure seen here, {name} a pending decision and {commit} the protected baseline.
6. Write each rule as in [writing a rule](references/writing-a-rule.md). A filled sample is in [example](references/example.md).

Save it as a tracked file at {contract path} and add one rule line that points to it. Later, correct stale facts as section 1 says; change a rule only from the user's literal words.

## Skeleton

```markdown
# Design contract: {project}
## 1. Precedence
Approved decisions, then this file, then older notes. A value, name or path changed on purpose: correct this file in the same change. Code that breaks a hard rule: fix the code or report it; the rule changes only when the user says so.
## 2. Stance
{stance}. It never overrides how the user asked to work.
## 3. Governing rule
A raw hex colour, raw pixel size or new breakpoint means you left the system.
## 4. Tokens
Source: {token file}. Per token: value, role, computed contrast for text pairs. How to add one.
## 5. Hard rules
R-1 {rule}. Check: {command, lint, or "judgement"}. Why: {one line}
## 6. Traps
{trap}. Check: {one line}
## 7. Pending
[decision pending: {name}] proposed default. Do not build it until answered.
## 8. Protected paths
{protected paths}, baseline {commit}, diff command. Review any output; never re-baseline silently.
## 9. Deliberate deviations and rejected ideas
## 10. Page overrides
A page file lists only what differs, and wins for that page.
## 11. Before UI work is done
Both themes, narrow, wide and breakpoint edges, keyboard focus, reduced motion, computed style. State what was not checked.
```

## Traps worth seeding

| Trap | One-line check |
|---|---|
| a utility that does not exist builds clean | search the built CSS for the class |
| element rules outside a cascade layer beat utilities | read the computed style |
| server render hides content until animation runs | view the page with scripts off |
| reduced-motion value differs on server and first client render | reload with the setting on and read the console |
| a hand-made container skips the shared gutter | compare left edges at one width |

Optional starter forbidden list for the user to edit, a default and not taste law: purple gradients by default, glass blur everywhere, bouncy springs, emoji as icons, very large radii everywhere.

Also worth a line each: empty, loading and error states are designed; and would this screen make the reader believe something untrue?
