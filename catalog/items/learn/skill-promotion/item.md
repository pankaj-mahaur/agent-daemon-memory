---
name: skill-promotion
description: "Use when a skill that lives in one repository should work in all your projects or be shared with your team. Checks the evidence, removes project and private detail, tests it, or says not yet."
---
# Skill promotion

Promoting is cheap to do and costly to undo: a skill with one project's habits now steers all the others. The answer may be "not yet".

## When to use

- A skill from one project helped in another.
- You want it at user level, or to hand it to someone.

## Not for

- Writing a new skill. Author it in the project first.
- Test cases alone. Use <<item:skill-evals>>.
- A skill that misbehaves. Use <<item:skill-repair>>.

## Steps

1. Ask for evidence: repeated real use on separate occasions, ideally in more than one project, mostly good feedback and no recent correction that is still open. A score, where one is kept, supports the case but does not decide it. Missing evidence means "not yet", plus what would change it.
2. Choose the scope. Stays in the project: framework conventions, layout, code style, error handling, domain terms, paths, endpoints, business rules. May go general: security practice, engineering habits, tool and git workflow. In doubt, leave it; promoting later is easy.
3. Search the existing skills. At about 70 percent overlap of triggers and content, extend that skill. Show the closest match either way.
4. Write a generic core. Each project keeps a thin overlay with its paths, commands and rules. Generalise with a plain "if the project has X" first, per-stack reference files next, and named placeholders last.
5. Record the origin, the date, the licence of anything borrowed, and one line per odd rule saying which failure it prevents. What gets shared stays in general words ("a private web project"), incident reasons included; the exact source goes in a private note outside the packet.
6. Put the draft in a throwaway project or temporary skill folder, with the original project skill absent. Write and run trigger and behaviour cases with <<item:skill-evals>>. Then, in a fresh session, make a normal request and confirm the draft loads and the result beats the one without it.
7. Scrub the final packet: every file, including examples, front matter, file names, the origin line and the test cases. Search for keys, e-mail addresses, home paths, host names, client and product names. Keep your own list of names that must not leak in a private, uncommitted file, its location held in an environment variable. Any hit stops the work until fixed, then search again. Employer or client material stays private.
8. Ask where to install, then write it at user level, from the source your installs copy from. The description says when to use it, not the steps: an agent may follow a summary and never open the skill. Every description costs context in every session, so look for one to retire.
9. To share, hand over the packet (files, origin, test cases) for a person to send. Publish nothing yourself.

## Stops

- A name or secret still matches after the fix.
- The origin or licence of borrowed text is unknown: do not share it.
- A file already exists at the destination: compare, do not overwrite.

## Done means

- The verdict is stated with its evidence: promoted, extended an existing skill, or not yet.
- The scrub search is clean on the final files.
- The fresh-session check ran, or the report says it did not.

## Failure modes

- One good session feels like proof.
- The wording is generic but the steps still assume one project's layout or release flow.
- The installed copy is edited instead of the source, and the next install erases the change.
