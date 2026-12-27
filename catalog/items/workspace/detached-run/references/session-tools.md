# Session tools and the monitor loop

Read when: choosing how to detach a job, or writing its wrapper and watcher.

| Situation | Tool | Start and inspect |
|---|---|---|
| Needs typed passwords, desktop | new terminal window | `setsid -f TERMINAL -e bash run.sh` (the flag differs per terminal; check its help), then read the state folder |
| Remote or unattended, may need input later | tmux | `tmux new-session -d -s JOB 'bash run.sh'`, then `tmux attach -t JOB` |
| Unattended service-style job | transient unit | `systemd-run --user --same-dir --unit=JOB bash /abs/path/run.sh`, then `journalctl --user -u JOB` |

The wrapper and the watcher must use the same absolute state folder: the relative `state` below works only when both start in the same folder, which is why the unit takes `--same-dir`.

To keep a window open for reading errors, use the terminal's hold option, or run `bash -c 'bash run.sh; read -r'` in it, since a failed step exits the script before any line at its end. Do this for a window only: an unattended job has nobody to press Enter. A user unit can stop at logout unless lingering is enabled: check on the machine.

## Wrapper that records its state

```text
#!/usr/bin/env bash
state=state; mkdir -p "$state/done"
exec > >(tee -a "$state/log") 2>&1
echo "running $$" > "$state/status"
trap 'echo halted > "$state/status"; exit 130' INT TERM HUP
step() {
  name=$1; shift
  [ -e "$state/done/$name" ] && return 0
  echo "STEP $name"
  "$@" || { code=$?; echo "failed $name $code" > "$state/status"; exit "$code"; }
  touch "$state/done/$name"
}
step example true
echo ok > "$state/status"
```

## Watcher with a timeout

Run it in the background or in a watch tool, never as a call longer than your tool limit.

```text
waited=0
while [ "$waited" -lt 3600 ]; do
  line=$(head -n 1 state/status 2>/dev/null)
  case "$line" in ok|failed*|halted) break ;; esac
  [ "$waited" -ge 60 ] && [ -z "$line" ] && break
  sleep 60; waited=$((waited+60))
done
echo "status: $line"; tail -n 20 state/log
```

A status still saying running with a quiet log may mean a prompt is waiting. Check that the recorded process id is alive: a killed or rebooted job never updates its status.
