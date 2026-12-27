---
name: atomic-release-script
description: "Use when writing or fixing how code is deployed to your own server: the site breaks or goes down on a release, or you cannot roll back. Release folders, health check, auto rollback."
---
# Atomic release script

Each release is built in a new folder while the old one keeps serving. A link named `current` moves only after the build succeeds. The script is for a Linux server (it uses GNU `mv -T`). Try it on a disposable server or a copy first.

The trap: a health check that only asks "does the site answer" passes when the restart failed and the old process is still serving. So the app must report which commit it runs, and the check must compare that. The app reads `REVISION` once at startup and returns the stored value. Do not serve the file as a static file or read it on each request: through `current`, the old process would then report the new commit.

## Fill in

- {app root}: folder holding `repo` (a clone), `releases` and `shared`
- {env file}: settings file kept in `shared`, never in the repository
- {data paths}: folders or files the running app writes (uploads, a file database), relative to the app folder, separated by spaces and not tracked in the repository; leave empty if there are none
- {install command}: installs locked dependencies
- {build command}: produces the runnable build
- {restart command}: restarts the service, allowed for the deploy user
- {version url}: address where the running app returns the commit it read at startup

## Skeleton

Make the service run from `{app root}/current`. Before the first run, copy existing {data paths} into `shared` and keep the originals. Save both parts below, in order, as one script outside the release folders, and run it as the deploy user, not as root, with a commit or `origin/` branch.

Build the release:

```text
#!/bin/sh
set -eu
root="{app root}"
git -C "$root/repo" fetch --quiet origin
sha=$(git -C "$root/repo" rev-parse --verify "$1^0")
stamp=$(date +%Y%m%d%H%M%S)
rel="$root/releases/$stamp"
prev=$(readlink "$root/current" || true)
mkdir -p "$rel"
git -C "$root/repo" archive -o "$rel.tar" "$sha"
tar -xf "$rel.tar" -C "$rel" && rm "$rel.tar"
echo "$sha" > "$rel/REVISION"
ln -s "$root/shared/{env file}" "$rel/{env file}"
for d in {data paths}; do
  if [ -e "$rel/$d" ]; then echo "$d is in the repository" >&2; exit 1; fi
  mkdir -p "$(dirname "$rel/$d")"
  ln -s "$root/shared/$d" "$rel/$d"
done
(cd "$rel" && {install command} && {build command})
```

Switch, check and go back if needed:

```text
point() (ln -sfn "$1" "$root/current.new" && mv -T "$root/current.new" "$root/current")
restart() { {restart command} || echo "restart failed" >&2; }
healthy() {
  for try in 1 2 3 4 5 6 7 8 9 10; do
    sleep 3
    curl -fsS --max-time 5 "{version url}" | grep -qF "$1" && return 0
  done
  return 1
}
point "$rel"
restart
if healthy "$sha"; then touch "$rel/HEALTHY"; echo "Live: $sha"; exit 0; fi
echo "Health check failed for $sha" >&2
if [ -z "$prev" ] || [ ! -f "$prev/HEALTHY" ]; then
  echo "Nothing healthy to return to; failed release stays" >&2
  exit 1
fi
point "$prev"
restart
if healthy "$(cat "$prev/REVISION")"; then echo "Previous release is back" >&2
else echo "Previous release is still down" >&2; fi
exit 1
```

After a run:

- Break the restart on purpose once, on the disposable copy: the check must fail and the old release must come back.
- Going back by hand is the same two moves: point `current` at an earlier folder that has a `HEALTHY` file, then restart. A folder without it failed or was never checked.
- Switching back restores code only. A database migration stays applied, so keep migrations readable by the previous release.
- Settings read at build time need a new release; settings read at start need only a restart.
- The script never removes old or failed folders. List them with dates, sizes and the `HEALTHY` mark. Keep the one `current` points to, the newest earlier marked one and any that still holds real data, and remove only the folders the user confirms.
