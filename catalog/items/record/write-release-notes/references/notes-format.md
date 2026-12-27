# Notes format and credit

Read when: you group changes or assign credit.

## Skeleton

```text
## <version> (<date>)
One-line headline.
### Highlights
### Added and changed
### Fixes
### Security
### Breaking changes (each with its migration step)
### Upgrade notes
### Thanks
```

Omit empty groups. Highlights are a few outcomes a user would care about; a small release may have none. Do not repeat a highlight in full further down.

One line per visible change, starting with what the user can now do or no longer suffers. Tests, CI, internal cleanup and routine docs stay out.

A withdrawn release stays listed, marked [YANKED], with the reason.

## Credit

- Credit each contribution once, to its verified human author, with known co-authors and the reporter of a closed issue.
- Leave out bots and AI agent accounts, also when listed as co-authors.
- An identity you cannot resolve stays unknown. Never guess a handle.
- When changes are grouped into one line, keep all their credits.
- Follow the thank-you style of earlier releases.
