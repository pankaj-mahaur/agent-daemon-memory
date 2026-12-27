---
name: windows-node-dev-gotchas
description: "Use when a Node or npm project breaks on a Windows machine: broken node_modules, ENOTEMPTY or EBUSY, native module or ESM path errors, an emulator that cannot reach your server."
---
# Node on Windows: traps and recovery

Read when: a Node or npm project fails on Windows and the code may not be at fault.

## Symptom table

### Node and npm

| Symptom | Cause | Fix | Confirm |
|---|---|---|---|
| `ERR_UNSUPPORTED_ESM_URL_SCHEME` naming protocol `c:` | A bare drive path reached `import()` | Convert it with `pathToFileURL(path).href`; if a tool does this, run it through the project's own npm script | The stack trace shows which `import()` got the path |
| `spawn npm ENOENT` from a script that starts `npm` | On Windows `npm` is a `.cmd` file, which `spawn` and `execFile` cannot launch without a shell | Use `exec`, or start `cmd.exe` with `/c`; keep untrusted input out of that command line | The same call starts in a terminal and fails from `spawn` |
| A package script works elsewhere and fails on Windows | npm runs scripts with `cmd.exe` by default, which lacks Unix syntax such as `VAR=value command` | Rewrite the line so it needs no shell syntax, for example as a small Node script | `npm config get script-shell` shows whether another shell is set |
| `NODE_MODULE_VERSION` mismatch or `ERR_DLOPEN_FAILED` | A native addon was built for another Node version | `npm rebuild <package>` under the Node that runs the app, then restart it | `node -v` and `node -p process.versions.modules` under that Node, against the numbers in the error |

### Shell and dev server

| Symptom | Cause | Fix | Confirm |
|---|---|---|---|
| A build fails with a strange config error in one terminal only | An editor or tool left a framework variable in that shell | Remove the stray variable from that session, rebuild | List the variables with the framework's prefix and echo the suspect one |
| A watch-mode dev server keeps old values after an env file edit | The watcher did not reload the env file | Stop and restart the dev server | The new value appears only after the restart |
| `curl` rejects ordinary flags | Windows PowerShell 5 aliases `curl` to `Invoke-WebRequest` | Call `curl.exe` | `Get-Command curl` shows an alias |

### Android emulator

| Symptom | Cause | Fix | Confirm |
|---|---|---|---|
| The app cannot reach your server on `localhost` | Inside the emulator, `localhost` is the emulator | In the standard Android Emulator use the special host-machine address listed in the Android emulator networking docs. Other emulators and physical devices differ | The same request works on `localhost` from the host |

### SSH

| Symptom | Cause | Fix | Confirm |
|---|---|---|---|
| `Bad permissions` on the SSH config or key | A tool or another environment rewrote the file and changed its access list | Back the file up, then reset its access list as below | `icacls <file>` lists your user and no unknown account |

Inspect and note the current entries, replace the inherited ones with a grant to your user, then list again. Remove any remaining unknown entry with `/remove`:

```text
icacls <file>
icacls <file> /inheritance:r /grant:r ($env:USERNAME + ':F')
icacls <file>
icacls <file> /remove "<account>"
```

## Broken node_modules

Compare before you delete. `npm ls <package>` reports the tree npm found, `Test-Path node_modules\<package>` shows the disk, and `npm ls <package> --all` shows which dependant wants another version.

Then, in this order, stopping when it works:

1. Stop the dev servers, watchers and editor tasks you started for this project. Do not kill every `node` process: other projects and tools run on it.
2. Check that `node_modules` is not itself a junction or symlink, from the project root. `npm ci` and the manual removal below both empty it entry by entry, so through a link they would empty the real folder it points to. In a project with workspaces, run the same check on each workspace's own `node_modules`:

   ```text
   (Get-Item -LiteralPath .\node_modules -Force).LinkType
   ```

   If this prints anything, do not install, list, mirror or delete through it: remove only the link with `cmd /c rmdir .\node_modules`. If `Test-Path .\node_modules` says it does not exist, go on. If the check fails for any other reason, stop and ask.
3. `npm ci`. It removes what is in `node_modules` and installs exactly what the lockfile says.
4. If removal fails on long or locked paths, clear it by hand, from the project root. Workspaces and `npm link` leave junctions that point at real source folders, and a mirror purge or a recursive delete in Windows PowerShell 5 can follow them and delete what is there. List the folder links first, at every depth, without going into any of them:

   ```text
   $queue = [System.Collections.Generic.Queue[string]]::new()
   $queue.Enqueue((Resolve-Path .\node_modules).Path)
   while ($queue.Count) {
     foreach ($dir in Get-ChildItem -LiteralPath $queue.Dequeue() -Directory -Force -ErrorAction Stop) {
       if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { $dir.FullName } else { $queue.Enqueue($dir.FullName) }
     }
   }
   ```

   Remove each link itself with `cmd /c rmdir "<path>"` and list again. If the listing stops on an error, the list is incomplete: try it in PowerShell 7. If it still fails, or any link cannot be cleared, stop and ask. Only then mirror an empty folder over `node_modules` and delete it. `/MIR` destroys whatever is in the target, so read the target path twice:

   ```text
   New-Item -ItemType Directory -Force $env:TEMP\empty-dir; robocopy $env:TEMP\empty-dir .\node_modules /MIR; Remove-Item -Recurse -Force .\node_modules
   ```

   Then run `npm ci` again.
5. Still the wrong version: a peer range is resolving to an old release. Pin both sides of the pair in `package.json`, install, and review the lockfile diff.

Deleting `package-lock.json` is the last step, not the first: every version may move. Keep a copy and ask first. The force option of `npm audit fix` can install breaking major versions; check the diff if trouble started after it.

## When the tool itself fails

Try the quick way once. If it fails for a reason about tooling (a search binary, an interpreter, a browser driver, a runtime version), do not retry it blindly: take the nearest stable fallback and report four things: what failed, why it is the tooling and not the app, what you used instead, and what remains unverified.
