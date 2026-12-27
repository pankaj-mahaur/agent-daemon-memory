---
name: line-endings-lf
description: "Use when a script, container entrypoint or git hook fails on Linux or CI with a carriage return error, is written on Windows to run elsewhere, or you must prove a commit holds LF."
---
# LF line endings for executed files

## Rule

Files a Unix-like system executes (shell scripts, entrypoints, git hooks) are committed with LF. The repository enforces it:

1. Add to the existing `.gitattributes`, or create it. List extensionless files by path:

   ```text
   *.sh text eol=lf
   docker/entrypoint text eol=lf
   ```

2. Convert the working copy in your editor, then run `git add .gitattributes`, then `git add --renormalize <paths>` for tracked files, and commit both.
3. Prove the commit, in a Unix-style shell; expect `0`:

   ```text
   git cat-file blob HEAD:path/to/script | tr -cd '\r' | wc -c
   ```

4. In CI, fail when `git ls-files --eol -- '*.sh'` shows `i/crlf` or `i/mixed`.

## Why

The kernel or shell reads the carriage return as part of the name, so the error blames something else: `'bash\r': No such file or directory`, `$'\r': command not found`, `bad interpreter: ...^M`, or an entrypoint "not found" that is plainly there. A personal `core.autocrlf` setting does not travel with the repository; the attribute does and overrides it.

`git ls-files --eol` shows the index (`i/`) and working tree (`w/`), not a commit. After a container fix, rebuild the image, or it keeps the old file.

## Exceptions

Windows `.bat` and `.cmd` files may stay CRLF; pin them with `eol=crlf`.
