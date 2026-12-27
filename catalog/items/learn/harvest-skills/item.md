---
name: harvest-skills
description: "Use when a milestone or long task ends and you want to know if it earned a new or updated skill. Applies a strict gate and reports what was left out and why."
---
# Harvest skills

Decide whether finished work earned a skill. "No skill, because ..." is a normal, good result.

## When to use

- A large task or milestone just ended.
- The user asks whether something from this session is worth saving as a skill.

## Not for

- The user has already decided to make a skill. Go straight to writing it: <<item:skill-author>>.

## Steps

1. List candidates: an error and how it was fixed, a correction the user made, a workaround for a tool quirk, a debugging technique that worked, a project convention.
2. Gate each one. It needs one of: the procedure was carried out twice and is likely again; it has five or more steps; the same task needed two or more corrections. It also needs a passing check or the user's acceptance afterwards. A single unverified success fails, because skills written from it tend to preserve the mistake.
3. Durability: will it matter later, in other work? If only today is served, put it in the session notes and stop.
4. Drop typos, one-off fixes, outages of outside services, facts already in instruction files and very short sessions with nothing verified.
5. Choose the strongest home, in this order: an automatic check, a standing instruction, a skill, a note. A lone fact or preference stays a note.
6. Search existing skills, other projects included, for one that owns the job. If about 70 percent is shared, propose enlarging it.
7. Place it. Useful in an unrelated codebase: make it personal-wide and remove local file names. Otherwise keep it in the project.
8. Apply the brakes: at most 2 candidates per session and 3 new skills in any 7 days (count by creation date or version history; say if you cannot tell). Each new skill takes listing space, so consider merging or retiring one.
9. For each candidate give a name for the general job, a description built from words the user would actually say (not a summary of the steps), and the origin: date and what broke. It grants no tools or permissions.
10. Report candidates and everything left out, each with its reason. Draft accepted ones with your skill-writing process.

## Stops

- Nothing passes the gate: report that and end.
- The user has not accepted a candidate: write no skill file.
- Either limit is reached: list the rest as waiting.

## Done means

- Every candidate is accepted, waiting or rejected with a reason.
- Each accepted one names its evidence and its home.

Check: for each accepted candidate, point to the run or the message that shows it worked.

## Failure modes

- Finding something to save because the user seems to expect it.
- Writing a second skill beside one that already covers the job.
- Describing one incident instead of the general job.
- Triggers made of keywords that nobody says when they need the skill.
