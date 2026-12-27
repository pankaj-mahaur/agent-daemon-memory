---
name: token-drift-scan
description: "Use when colours or spacing no longer match across screens because values are typed straight into the code. A read-only scan listing each one and the nearest design token."
---
# Token drift scan

The scan only reads. It reports; a person decides what to replace.

## Steps

1. Find the token source: the file that declares the colours, spacing, type and radius. The script compares hex colours and px or rem lengths. Tokens in another notation, several files, JSON or a theme object must first be exported to one file of `--name: value;` lines in those units, outside the source folder.
2. Run the short script in `references/scan.md` against that file and the source folder. If the token file also holds component rules, keep it inside that folder: only its declarations are skipped. Send the output to a file outside the repo.
3. Check the first line. `tokens read: 0` means the wrong file or notation, not a clean codebase. Compare `files scanned` with what you expect.
4. Sort the lines into the buckets below and report counts first, then `file:line - literal - nearest token`.

## Buckets

| Result | Meaning | Suggest |
|---|---|---|
| `exact` | same value as a token | replace |
| `near` colour | OKLab distance up to 0.02 | replace after a look on the real background |
| `near` length | within 1px | replace only if the layout survives it |
| `none` | no close token | used once: keep; repeated: propose a new token to the user |

The two limits are starting points. A literal gets the nearest value, not the right meaning: a border grey can match a text token. Choose by role, and by property: the script may offer a spacing token for a font size.

## Traps

- The costly one is bulk replacing `near` hits. Each is a visible change, and it is small enough to pass review unseen.
- A literal is not always drift. Skip third-party brand colours, email HTML, canvas or chart code that cannot read CSS variables, and media query breakpoints.
- Anchors and ids such as `#add` or `#bed` look like hex colours. Drop them.
- Arbitrary utility classes hide literals. The script catches the value inside the brackets, not a class that uses a different default scale.
- Named colours, `rgb()`, `hsl()`, `oklch()`, 8-digit hex, negative signs and values built in code are not read. Nor are the token declarations in the token file, or that whole file if it is outside the scanned folder. Say so in the report.

## Report

State what was scanned, the token file, the counts per bucket and what was not covered. A scan shows the source, not the rendered page: write "not verified on screen" unless you looked.

For utility-framework projects, read `references/stack-tailwind.md`.
