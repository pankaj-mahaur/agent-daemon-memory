---
name: skill-doctor
description: "Use when the wrong skill keeps firing, two skills compete for one request or the skill list is too big. Reports collisions and listing cost, and changes nothing."
---
# Skill doctor

A read-only report on why skills collide and what the listing costs. It compares words offline, so mark every overlap finding as based on words only.

## When to use

- The wrong skill fires, or two seem to compete.
- The skill list is long and you want to know what collides or duplicates.

## Not for

- Deciding whether one skill is still worth keeping.
- Repairing a skill that gave wrong instructions.
- Testing whether one skill loads for the right requests: <<item:skill-evals>>.

## Steps

1. Scan user, project and plugin skill folders, including nested ones. For each skill record name, folder, description, body length and invocation settings. Report which locations were found and which were not.
2. Cost: total characters of names and descriptions that the model is shown, and the ten largest. Look up the tool's current listing limit in its documentation, or give no limit.
3. Report:
   - Look-alike pairs: shared significant words divided by all significant words of the two names and descriptions, common words removed. Sort by that share and read both descriptions for the ten highest. Compute every pair with a small throwaway script in a temporary folder, then delete it. If no script can run, list suspected pairs as "not scored", with no number.
   - Close neighbours whose descriptions never say what they are not for.
   - Descriptions that are too long or bury the trigger past the first 150 characters.
   - Descriptions that only summarise the procedure: an agent may follow the summary and skip the body.
   - The same name in two places, and which wins according to the tool's current documentation.
   - A skill naming one project but installed for the user.
   - Front matter a strict parser rejects, such as an unquoted value starting with a bracket.
   - Links and references that do not resolve, installed copies that differ from their source, bodies over 500 lines.
4. Never fired: claim it only from a usage log, and state the span it covers. Under about a month, or with no log, say unknown.
5. Recommend controls: make orchestration and side-effect skills typed only if the tool allows it, move stack-specific skills into their project, hide third-party skills by settings.
6. Propose at most 3 description edits, description text only, each shown before and after.

## Stops

- A location cannot be read: report it as not scanned.
- The user has not approved a proposed edit: change nothing.
- A plugin skill: never edit it.

## Done means

- The report names scanned and unscanned locations, the listing cost and each collision, with its score where one was computed.
- No file changed during the report.

Check: open both descriptions of the highest-scoring pair and say whether the jobs really differ.

## Failure modes

- Treating word overlap as proof. Two skills can share words and differ in job, or clash using different words.
- Calling a skill dead on a young or missing log.
- Proposing an edit to a generated copy when the source lives elsewhere.
