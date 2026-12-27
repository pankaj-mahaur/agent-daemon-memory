# pm2 or systemd

Read when: choosing or debugging the process manager.

## Choosing

- systemd: one app, logs in the journal, restart policy and limits in the unit.
- pm2: several apps, graceful reload in cluster mode. It needs its startup service and a saved process list, or apps do not return after a reboot.

## Traps

- If a service unit owns pm2, restart through systemd. Running pm2 update, kill or resurrect in your shell session can move the daemon out of the unit.
- Kill by the process id from the listening port or the unit. A command-line pattern can also match your own remote shell.
- pm2 may restart an app with its saved environment. Check the live process after an env change.
