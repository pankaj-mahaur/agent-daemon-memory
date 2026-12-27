---
name: ci-deploy-debug
description: "Use when a deploy fails as a CI job on your own runner but works by hand on the host. Compares the two environments, reproduces the job's, fixes it and proves it with a real run."
---
# CI deploy debug

A deploy script that works for you and fails for the runner is meeting a different environment: user, variables, search path, startup files, working directory. Treat it as a fixed difference, not as flakiness.

## When to use

- A deploy job fails on a self-hosted runner and the same script works over SSH.
- The build passes, then the restart step says the app or process does not exist.
- Merged changes do not reach the server, or deploy jobs sit queued.
- The log warns that the home variable is unset.

## Not for

- Failing tests or lint in a pipeline. Fix those as ordinary red checks.
- Planning a deploy or a rollback.
- A live app that misbehaves after a good deploy: <<item:debug-triage>>.

## Steps

1. Read the failed step's log before any rerun. Read results job by job: a job allowed to fail leaves the run green, and a matrix can bury a red one. A pass on rerun explains nothing.
2. If jobs are queued, check the runner. On the host its service log should show it listening, and its labels must include every label the job asks for. No matching online runner looks exactly like deploys that stopped. A registration token is a secret the user handles.
3. Compare the two sides: user id, home, search path, shell, working directory, umask and the versions of the tools the script calls. A service gets far less than your SSH session and may skip your shell's startup file. Print only the variables you name. The full environment holds tokens.
4. Check who owns the daemon. A process manager keeps its state per user and per state folder, normally under home. With another user or another home it starts a second, empty daemon without complaint, and a healthy app is reported as not found.
5. Reproduce as the job runs: the runner's user, the job's checkout folder and a cleared environment. Take it from the job's worker process, which ends with its job, so save a copy while the job runs and replay after it ends: two deploys must not share a checkout. The copy holds tokens: a new file outside the checkout that only the runner's user can read, never printed, deleted after the replay. If no worker copy can be taken, save the runner process's environment the same way and add the variables from the runner's own environment file. In both cases add those the workflow sets. A plain SSH run repairs the very difference you are hunting. On Linux, as the runner's user, with PID, SNAPSHOT (a full path), CHECKOUT and DEPLOY_SCRIPT replaced, save while the job runs:

   ```text
   (umask 077; cat /proc/PID/environ > SNAPSHOT)
   ```

   When that job has ended and no other can start in this checkout, replay it, which loads the variables without printing them:

   ```text
   env -i bash -c '[ -s SNAPSHOT ] || exit 1; while IFS= read -r -d "" kv; do export "$kv" 2>/dev/null; done < SNAPSHOT; cd CHECKOUT && bash DEPLOY_SCRIPT'
   ```

   The script really deploys, so use a safe target or a dry run, or get a yes first. Tokens issued for that job may have expired.
6. If it now passes, something is added or removed inside the job. Print the variable names, not values, from a job step and compare.
7. Fix in two places. Set the home and state folder in the runner's environment settings and restart the runner. Also make the script set them only when empty, before its first process-manager call. The first covers every step, the second survives a rebuilt runner.
8. Remove the stray daemon only after its listing shows no real app and its state folder is not the live one. Ask first.
9. If the proving run deploys to a live target, get a yes first. Prove it with a real run: job succeeded, app uptime reset, and the health check or version marker shows the new build.

| File | Read when: |
|---|---|
| references/stack-github-actions.md | the runner is a GitHub Actions self-hosted runner |
| references/gitlab-runner.md | the runner is a GitLab Runner |

## Stops

- A run that deploys to a live target, to reproduce or to prove the fix: ask first.
- Restarting the runner would cut off a running job: wait or ask.
- Removing a daemon, state folder or user needs the user's yes.
- A secret turns up in a log: say so, so it can be rotated.

## Done means

- The cause is named as one difference between the two environments.
- The fix sits in the runner settings and in the script.
- A real CI run deployed, and the running build is the new one.

## Failure modes

| Symptom | Likely cause |
|---|---|
| queued for ever | no online runner, or a label mismatch |
| process not found at restart | other user, home or state folder |
| command not found, or the wrong version | shorter search path; a version manager loaded by a startup file |
| native module version error | built under another runtime version; rebuild it with the runner's |
| permission denied | files owned by another user |
| hangs or fails at restart | a password prompt the job cannot answer |

A container executor fails for other reasons (image contents, mounted sockets) that these steps do not cover.
