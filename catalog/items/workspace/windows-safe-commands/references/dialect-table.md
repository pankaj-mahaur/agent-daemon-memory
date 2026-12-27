# Dialect table

Read when: a bash command has no row in the main table, it behaves differently in Windows PowerShell 5.1, or the person uses cmd.

## Files and text

| bash | PowerShell |
|---|---|
| `ls -la` | `Get-ChildItem -Force` |
| `cp -r a b` | `Copy-Item -Recurse a b` |
| `tail -n 20 f` | `Get-Content f -Tail 20` |
| `tail -f f` | `Get-Content f -Tail 20 -Wait` |
| `grep pat f` | `Select-String -Pattern 'pat' -Path f` |
| `grep -r pat .` | `Get-ChildItem -Recurse -File \| Select-String -Pattern 'pat'` |
| `wc -l f` | `(Get-Content f).Count` |

## Variables and exit status

| bash | PowerShell |
|---|---|
| `echo $VAR` | `$env:VAR` |
| `unset VAR` | `Remove-Item Env:VAR` |
| `printenv` | `Get-ChildItem Env:` |
| `echo $?` after a program | `$LASTEXITCODE` |
| `source .venv/bin/activate` | `.venv\Scripts\Activate.ps1` |

A variable set with `$env:` stays for the rest of that session, unlike the bash `VAR=x cmd` form. Remove it if later commands must not see it.

## Differences in Windows PowerShell 5.1

| Case | What happens | Use |
|---|---|---|
| `cmd1 \|\| cmd2` | parse error; added in PowerShell 7 | the line under this table |
| `curl` | an alias for `Invoke-WebRequest`, so curl flags fail | `curl.exe` |
| `cmd > file` | writes UTF-16, which many tools misread | `cmd \| Set-Content -Encoding utf8 file` (5.1 adds a byte order mark) |

For `cmd1 || cmd2` in 5.1:

```text
cmd1; if (-not $?) { cmd2 }
```

## Processes and ports (PowerShell)

| Job | PowerShell |
|---|---|
| find the process listening on a port | `Get-NetTCPConnection -LocalPort 3000 -State Listen \| Select-Object OwningProcess` |
| see what that process is | `Get-Process -Id 1234` |
| force it to end | `Stop-Process -Id 1234 -Force` |

Before ending a process, show its number and name and get a yes. This holds for cmd too.

## cmd (Command Prompt)

Use double quotes; cmd does not treat single quotes as quoting.

| bash | cmd |
|---|---|
| `export VAR=x` | `set "VAR=x"` |
| `echo $VAR` | `echo %VAR%` |
| `unset VAR` | `set "VAR="` |
| `a && b` | `a && b` |
| `a \|\| b` | `a \|\| b` |
| `ls -la` | `dir /a` |
| `cat f` | `type f` |
| `rm f` | `del "f"` |
| `rm -rf build` | `rmdir /s /q "build"` |
| `mkdir -p a/b` | `mkdir "a\b"` |
| `cp a b` | `copy "a" "b"` |
| `cp -r a b` | `xcopy "a" "b" /e /i` |
| `grep -r pat .` | `findstr /s /c:"pat" *` |
| `which tool` | `where tool` |
| `2>/dev/null` | `2>nul` |
| `"~/x"` | `"%USERPROFILE%\x"` |
| process on a port | `netstat -ano \| findstr :3000` |
| name of process 1234 | `tasklist /fi "PID eq 1234"` |
| `kill -9 1234` | `taskkill /PID 1234 /F` |

A variable set with `set` stays for the rest of that window.
