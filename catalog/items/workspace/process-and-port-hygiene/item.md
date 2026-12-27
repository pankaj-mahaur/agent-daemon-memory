---
name: process-and-port-hygiene
description: "Use when a port is taken, an old server may still be running, you must find which instance is serving, stop a process, or a tool is not found: identify the process first and stop it by id."
---
# Processes, ports and stale servers

Read when: a port is taken, a server may be old, or you are about to stop something.

## Who holds the port

PowerShell, then the command line of the id it prints:

```text
Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalAddress, OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId=1234" | Select-Object CommandLine, CreationDate
```

Linux or macOS:

```text
lsof -nP -iTCP:3000 -sTCP:LISTEN
ps -o pid,ppid,lstart,command -p 1234
```

Also read the listen address: a server on the IPv4 loopback and another on the IPv6 loopback can share a port number, and `localhost` may reach the one you did not expect.

## Stale server

A process started before your last change or build may still serve the old code. If your new server failed to bind, requests still succeed, so "200" proves nothing. Compare the start time with the change, and request something only the new code returns.

## Stopping

- Stop only what you started. For anything else, say what holds the port, offer another port, and stop it only after the user says yes.
- Stop by process id, not by name or command pattern. A pattern can match unrelated servers, and even the shell running your command.
- Stopping a parent may leave its children listening. Check the port again.
- If it comes straight back, a supervisor (service manager, watcher, container) is restarting it. Stop it there.

## Child process cannot find a tool

`npm run` puts the project's `node_modules/.bin` on `PATH`; a process started another way does not get it, and a long-running parent keeps the `PATH` it had at launch. Print `PATH` from inside the child, then pass the tool's full path or extend the child's environment, and restart the parent after installing something.
