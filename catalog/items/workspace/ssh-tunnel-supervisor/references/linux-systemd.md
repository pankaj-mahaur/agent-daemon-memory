# Watcher as a systemd user service

Read when: the client machine runs Linux with systemd.

This is standard practice rather than a tested setup: check the options in the systemd and ssh manuals and test on your machine.

## Unit

Save as `~/.config/systemd/user/tunnel.service`, after looking for an existing one:

```text
[Unit]
Description=SSH forward

[Service]
ExecStart=/usr/bin/ssh -N -L localhost:LOCALPORT:localhost:REMOTEPORT -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 HOSTALIAS
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
```

```print
systemctl --user daemon-reload
systemctl --user enable --now tunnel.service
systemctl --user status tunnel.service
journalctl --user -u tunnel.service
```

## Find the process on the port

```print
ss -ltnp
ps -o args= -p PID
```

PID is the one `ss` shows for the local port. If it is the unit's own ssh, restart the unit and do not end the process. A stale forward started by hand is ended with `kill PID`, only when its arguments match this tunnel.

## Probe on a timer

The probe script runs once: probe; on failure run `systemctl --user restart tunnel.service`. It never starts its own ssh, which would fail on the taken port and compete with the unit. Save as `tunnel-probe.service` and `tunnel-probe.timer` beside the unit, with SCRIPT as the full path:

```text
[Unit]
Description=SSH forward probe

[Service]
Type=oneshot
ExecStart=SCRIPT
```

```text
[Unit]
Description=SSH forward probe timer

[Timer]
OnActiveSec=30
OnUnitActiveSec=30
AccuracySec=5

[Install]
WantedBy=timers.target
```

```print
systemctl --user daemon-reload
systemctl --user enable --now tunnel-probe.timer
systemctl --user list-timers
```

## What it does not cover

- `Restart=always` reacts only when ssh exits, not to a dead remote service: that is what the timer is for.
- To run without an active login: `loginctl enable-linger`.
- The service needs a key it can use with no passphrase prompt. Limit what that key may do on the server.
- To suspend, stop the timer first, then the service. `Restart=always` does not undo an explicit stop.
