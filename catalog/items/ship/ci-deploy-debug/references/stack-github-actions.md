# GitHub Actions self-hosted runner

Read when: the failing job runs on a GitHub Actions self-hosted runner.

Checked in the runner documentation and source on 2026-12-24.

- The service name is in the `.service` file in the runner folder. Follow its log with `journalctl -u <that name> -f`; an idle runner prints "Listening for Jobs".
- On Linux, `sudo ./svc.sh status`, `stop` and `start` control it. `./svc.sh install <user>` picks the user it runs as.
- The service takes its search path from the `.path` file in the runner folder, written from the shell that configured it. A tool installed later can be missing from it.
- Extra variables go in the `.env` file there, one `NAME=value` per line. It is read at startup, so restart the runner.
- The listener reads `.env` after it has started, so its Linux environ file lacks those lines. The `Runner.Worker` process, present only while a job runs, has them. When copying from the listener instead, add the `.env` lines on top.
- For more step output, set the repository secret or variable `ACTIONS_STEP_DEBUG` to `true` and rerun.
- The `_diag` folder holds the runner and worker logs. Use them for runner faults and the job log for script output.
