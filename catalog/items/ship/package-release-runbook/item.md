---
name: package-release-runbook
description: "Use when publishing a package version to a registry. Gives the order: version bump, dry run with checksum, beta, a human OK for latest, tags and consumer pins."
---
# Package release order

Read when: you are about to publish a version of a package that other projects install.

A published version cannot be taken back and reused. On npm the same name and version can never be published again, even after unpublishing. Every check therefore sits before the publish.

## 1. Bump change

One reviewed change holds the whole bump:

- the version in every manifest and lockfile that carries it
- the changelog section for that version
- install commands in docs that pin a version
- generated files, including golden or snapshot outputs, rebuilt by their generator and not edited by hand

After regenerating, read the diff. A change beyond the version string is a behaviour change: stop and explain it before merging.

Search for the old version string to find what you missed. Merge only when checks are green, and release from that merged commit.

## 2. Dry run

Build the artifact without publishing, preferably with the same pipeline that will publish. With npm:

```text
npm pack
sha256sum <tarball>
```

Record the checksum. Unpack into a new empty folder and look at it: the file list holds what should ship and no secrets, tests or local files; every version string inside equals the new one; the package installs from the tarball and its entry point starts.

If the pipeline builds again for the real run, compare its checksum or file list with this one. A difference you cannot explain stops the release.

## 3. Beta first

By hand, publish the very file you checked, since publishing the folder packs it again:

```text
npm publish <tarball> --tag beta
```

Publishing a ready file may not run the package's publish-time scripts, so run those checks before packing. Through a pipeline, keep the compare from step 2 and note the checksum of the artifact it actually published.

Without `--tag`, npm applies `latest`, which is what a plain install picks up. `--dry-run` previews a publish but is ignored by `npm dist-tag`, so never rehearse tag moves with it.

A package that was never published may get `latest` on its first publish even with a beta tag. Get the OK in step 4 before that publish, and read `npm view <package> dist-tags` after it.

Proof of publish is the publish job's own success line naming the package and version. The registry view can lag by minutes, so a "not found" right after is not a failure.

If a pipeline run fails part way, first check whether the version reached the registry. Re-run only the failed steps of that run: a fresh run may build from a newer commit under the same version.

Try the beta by installing it by its exact version in a clean folder, and use it on one real task.

## 4. Latest, on a person's OK

Moving `latest` changes what every new user gets. Ask a person each time, naming the version, the checksum of the published artifact and what was tried in beta. An OK for the last release does not carry over.

```text
npm dist-tag add <package>@<version> latest
```

To undo, point `latest` back at the previous version with the same command, then fix forward with a new version number.

## 5. Tags

Tag the merged commit that was published, not a branch that was about to be merged:

```text
git tag -a v<version> <commit> -m "<package> <version>"
```

Check the commit, then the person sends that one tag to the remote:

```print
git push origin v<version>
```

Protected tags cannot be moved afterwards.

## 6. Consumer pins

Projects that pin an exact version do not move by themselves. For each, open a change that installs the new version exactly, updates the lockfile and runs that project's tests. Publish first and pin second: a pin to an unpublished version breaks its install.

## Traps

- Dry run on one commit, publish from another.
- A broken version already public: deprecate it with a message and release a fix. Unpublishing does not free the number.

The npm behaviour above was checked in the npm documentation in December 2026.
