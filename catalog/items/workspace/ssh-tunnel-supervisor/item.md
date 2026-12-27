---
name: ssh-tunnel-supervisor
description: "Use when a service behind an SSH port forward must stay reachable: open, check, stop or supervise the tunnel, or find why it is dead while ssh still runs."
---
# SSH tunnel supervisor

Keep a loopback-only service on a remote host reachable through a local SSH forward, and notice when it is not. The costly trap is trusting the process list: an ssh process can hold the port and forward nothing.

## When to use

- A client on your machine gets connection refused or a timeout for a service reached through a port forward.
- You want the tunnel to come back by itself after sleep, a network change or a reboot.
- Data that should reach the remote service arrives late.

## Not for

- Keeping a long one-off command alive on a remote host.
- Disk space or log checks on the server.
- Publishing a service to other people.

## Steps

Collect the SSH host alias, local port, remote port, a probe (a request only the live service answers, such as a health call) and the interval (default 30 seconds).

| File | Read when |
|---|---|
| `references/stack-windows.md` | the client machine runs Windows |
| `references/linux-systemd.md` | the client machine runs Linux with systemd |

1. Probe through the local port. If the probe passes, change nothing. A live ssh process is not evidence.
2. If it fails and a stale forward for **this** tunnel exists, identify it by its command line and forward specification (list it with the commands in the platform file) and end only that process. Never end every ssh process.
3. Open the forward, loopback on both ends, no remote command. Use a host alias or DNS name, not a literal IPv4 address, which can fail on IPv6-only networks with address translation:

```print
ssh -N -L localhost:LOCALPORT:localhost:REMOTEPORT -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 HOSTALIAS
```

   For unattended runs add `-o BatchMode=yes`, with key login already working. The keepalive values are starting points.
4. Probe again. If it still fails, check the remote end first: is the service active and listening on loopback there?
5. Supervise with one watcher script that you write, after looking for an existing one. It has four modes:

| Mode | Does |
|---|---|
| open | probes; if it passes, does nothing, else restores the forward (steps 2 and 3) |
| status | probes and reports the forward and the watcher; changes nothing |
| stop | stops the watcher, then this tunnel's forward |
| watch | repeats open on the interval |

   In watch mode it writes a timestamped state file and keeps the ssh log. Under systemd the unit holds the forward, so follow the Linux file for restoring and stopping.
6. When asked for status, probe afresh. The state file is an old sample. Check the watcher separately: if it died, the forward may keep running and status looks fine while nothing will restore it.
7. To suspend on purpose, stop the watcher first, then the forward. Stopping only the forward lasts until the next probe. To resume, start the watcher.
8. Test what you claim: end the forward and watch it return, then have the user reboot or sign out once when they are ready; never do it yourself, and until they do, that test is not run. Report which tests ran and which did not.

## Stops

- The process on the port is not recognisably this tunnel: show it and ask.
- The host key is unknown or changed, or login needs a password on an unattended run: the user fixes that.
- The only way forward seems to be binding the service or the forward to all interfaces. Do not: it adds a public and often unencrypted port.

## Done means

- A real request through the local port succeeds.
- The watcher is confirmed running, separately from the forward.
- The report names the restore and reboot tests as passed or not run.

## Failure modes

- A client reports no error but data is missing on the server: it may be holding it locally or have dropped it. Check its own warnings.
- The tunnel is back but the client still fails: some programs connect only when they start, so reconnect or restart it.
- Connection refused right after boot: the watcher may need a couple of minutes. Retry before repairing.
- A passing probe does not show that earlier requests arrived: check the client and the server.
