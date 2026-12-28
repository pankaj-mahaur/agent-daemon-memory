> Beta, untested on Cursor: no run in a real Cursor has checked this yet.

# /flow-undo

Run id: (the text the user typed after the command) (none: list the undo points with their age and change nothing)

While the run is running, or before Apply, there is nothing to undo in the user's tree: say so in one line, name the run's workspace, and change nothing. After Apply, restore each file Apply wrote to its version from the undo point, only where the file still holds exactly what Apply wrote (remove a file Apply created); leave anything changed since and list it. Each restore is checked right before the write. The command the user typed is the go-ahead: ask nothing.
