# Issue tracker document

Read when: drafting `docs/tracking/tracker.md`.

Whatever the tracker, the document shows how to create an item and how to read one together with its discussion.

## GitHub, with gh

```text
create    gh issue create --title "..." --body-file <file>
view      gh issue view <n> --json title,body,state,labels,comments
list      gh issue list --state open --label <label> --limit 200
comment   gh issue comment <n> --body-file <file>
label     gh issue edit <n> --add-label <a> --remove-label <b>
close     gh issue close <n>
```

Plain `--comments` is not enough: when output is piped, as in an agent's shell, `gh` prints only the comments, without title and body.

## GitLab, with glab

Comments are called notes; change requests are called merge requests. Confirm each flag in the installed version's help.

```text
create    glab issue create --title "..." --description-file <file>
view      glab issue view <n> --comments
list      glab issue list --label <label> --per-page 100
comment   glab issue note <n> --message "..."
label     glab issue update <n> --label <a> --unlabel <b>
close     glab issue close <n>
```

## Traps for hosted trackers

- List commands return a limited page by default: set the limit and state.
- Send a multi-line body from a file or heredoc, not an inline string.
- To close with a reason, post the comment first and then close.

## Local Markdown files

```text
work-items/<topic>/overview.md
work-items/<topic>/001-<short-name>.md
work-items/<topic>/002-<short-name>.md
```

Each item file starts with a `State:` line that holds a triage label. Replies are added below a `## Discussion` heading. A new item takes the next free number.

## Other tracker

Record the user's paragraph as written, then add how to create, read, comment, label and close. Mark anything they did not say as unknown.
