---
name: shared-host-rules
description: "Use when a server also hosts other sites or projects and you are about to write, delete, restart or clean up there. Keeps every command inside what is yours."
---
# Shared host rules

## Rule

Before the first command on a machine that also runs other people's work, write a scope table:

| Row | Yours | Neighbours, by role: never touch | Shared |
|---|---|---|---|
| folders, databases, jobs | | | |
| containers, services, ports | | | |
| site config files, web server, proxy, process manager | | | |

- Record status code and body size for your site and each neighbour. Compare after the change and a few minutes later.
- Act only inside your rows. No prune or bulk cleanup. No compose stop or down outside your own project folder.
- Shared proxy or web server: edit only your site file, test the whole config, reload, never restart. If the test fails, undo the edit.
- A site block keeps the TLS options of the default block on that port.
- Take a process id from the listening port or the unit, never from a name pattern.
- Run no process-manager update or restore from your login session when a service supervises it.
- Delete only from a printed, confirmed list, after a backup compared byte for byte.
- Keep a registry of files placed or edited by hand. Redeploys and restores leave them alone until someone decides.
- Never widen directory access to read a file. Test access as the account that will use it.

## Why

A cleanup or restart started in your folder still reaches the whole machine. A traverse-only parent does not hide a file whose path is known. Empty output may only mean your account cannot see.

## Exceptions

If the whole server is yours, or you have the neighbours' agreement, you may restart or clean shared parts in an announced window.
