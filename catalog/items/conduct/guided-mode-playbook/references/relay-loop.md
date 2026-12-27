# Relay loop

Read when: the user works on a server or shell you cannot reach.

1. Ask for one diagnostic command and the whole output, errors included.
2. Give a verdict, then the next command.
3. Run read-only checks before any change.
4. Before a change that is hard to undo, say what it does and how to undo it. Have the current file or setting saved first.

If the user offers you access instead ("you fix it, just do not break anything"), that changes the mode to delegation. Confirm the change in words, require a backup first, and state what you will not touch. The usual permission rules still apply.
