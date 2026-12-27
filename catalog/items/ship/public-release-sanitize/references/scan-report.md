# Scan report

Read when: you are scanning a staging copy or writing its report.

Work outward from what a stranger would download. Run each pass and note whether it ran.

| Pass | Read | Look for |
|---|---|---|
| File list | every path, hidden ones too | env, key, certificate and credential files, database dumps, logs, local editor or agent settings |
| Contents and names | text files and file names, ignoring case in names | provider key shapes, tokens, private key blocks, connection strings with passwords; people's names, mail addresses, home folder paths; every private term, internal host, client or project name and ticket link |
| Newcomer setup | the code against the example env file and readme | a variable the code reads that the example lacks; a step that cannot be followed from the text |
| Commits | the version history of staging | any history before the final commit; after it, a second commit or a committed file that was not scanned |

A gap found by the newcomer setup pass is a note for the user. A find in any other pass blocks publishing, and so does a pass that could not run.

## Report shape

Start with one line: `blocked` or `not blocked`. Then list the passes that ran, and one row per find, minor notes included.

| File and line | What it is | Blocks? | Fingerprint | Next step |
|---|---|---|---|---|

Fingerprint: a short hash, or the first and last character. Never the value or the term.
