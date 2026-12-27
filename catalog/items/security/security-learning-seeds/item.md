---
name: security-learning-seeds
description: "Use when an agent's memory for a new project should start with security lessons and good habits: keys, tokens, secrets, scans, cleanups and production changes."
---
# Security handling lessons

Starter lessons for a project's memory. Each arrives waiting for your review, and the Not when column says where it did not hold.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| A security scan has finished removing what it found | The system is about to be called clean | One tool's verdict is read as the end of the check | Confirm with a second, independent check first | The system is due to be wiped and rebuilt anyway |
| A scan verdict is about to be relied on | Nobody knows what the scan actually covered | Only the result line is read | Check that the tool is up to date and which checks ran, then cover the gaps | The run was a quick look and is reported as one |
| Findings are passed on while a report exists | Figures are quoted from recollection | A remembered summary stands in for the source | Take figures from the report itself and restate them | No report exists, so the figures are labelled as recalled |
| A key reaches a chat, warned against or not | Work is about to carry on with the same key | A warning is treated as the fix | Count the key as exposed and ask for its rotation | The string was a documented placeholder or a dead test value |
| Rotation of an exposed key was put off until later | The old key stayed live after the session | The delay had been noted nowhere | It was written down as open, with an owner, and raised again at the end | The key had already been revoked and checked as refused |
| A credential had to reach a script or another person | The value travelled through chat and terminal history | The value had been handed over instead of its name | The environment variable was named and the value set directly by its owner | The value was public by design, such as a site identifier |
| A key that looked right was rejected | Settings were changed at random | The pasted value had been cut short and nobody had compared it | Its length and last four characters were compared with a copy that worked, and the base address was checked, without printing the key | The provider had reported an outage |
| A credential has been replaced | Something that used the old one stops working | One stored copy was missed | List every place that holds a copy and update each | Only one copy exists and it is read directly |
| Credentials for a service were about to be shared or used | Keys from a different account were offered | Which identity the work belonged to had not been stated | The account was named and confirmed before any key was used | Only one account existed for that service |
| A folder or a set of generated files was being cleaned | Removal was about to follow a vague word such as junk | Keep and remove had not been listed | Both lists, with counts and sizes, were shown and confirmed first | The files were build output that one command recreated |
| A permission check blocked a write to production storage | Another route to the same write was tempting | The block had been read as a fault | The exact command was given to the person to run, and its output was read back | The person changed the permission rule themselves |
| An outside tool is to be connected to a service account | Nobody knows whether the provider allows it | The provider's terms are unread | Read the current terms on the provider's page before connecting | The tool is the provider's own |
| A schema patch against production was proposed | The person did not recognise the change | It was about to run with no plain explanation | What it touched and how to undo it were explained before anything ran | It ran only on a disposable local copy |
| A database migration had half applied on a live server | Running it again was about to fail or repeat changes | The recorded migrations did not match the schema | A backup was taken, both were compared, only the missing part was applied and the migration was recorded as done | The database held only reproducible test data |
| A server problem is to be diagnosed | A check can turn into an unplanned change | Looking and changing are not separated | Run read-only commands first and name each change before it runs | The server is a throwaway that can be rebuilt |
