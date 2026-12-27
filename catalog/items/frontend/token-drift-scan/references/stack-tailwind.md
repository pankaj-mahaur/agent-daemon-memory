# Tailwind CSS 4

Read when: the project uses Tailwind CSS 4.

- Tokens are CSS variables in a top-level `@theme` block, such as `--color-*`, `--text-*` and `--radius-*`. Point the scan at that file.
- Spacing comes from one base value, `--spacing`, 0.25rem by default. So `p-[12px]` is `p-3` at a 16px root size; the script will not know that. Report spacing literals that are multiples of 4px as scale steps, unless the base was changed.
- By default only theme variables in use are written to the built CSS. Read tokens from the source file, not from the build.
- Default theme values are not in your file. A literal equal to a default colour shows as `none`.
