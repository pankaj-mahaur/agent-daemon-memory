---
name: ci-bootstrap
description: "Use when a repository needs automated checks and has none that fit: add CI, repair a workflow file copied from another repo, or recreate checks on a new build service. Shows every change, ends on a green remote run."
argument-hint: "[CI platform]"
---

# CI bootstrap

The goal is a first green run that would have gone red on a real mistake.

## When to use

- A repository has no pipeline, or has a copied one that does not match the project.
- The project is moving to another CI platform.

## Not for

- A pipeline that exists and is red: fix it until green instead.
- Picking pipeline skeletons and gates only: use ci-pipeline-starter.
- Designing the deployment.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | standard |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. **Look for existing pipeline files.** If one exists, say so and ask whether to replace it. Keep one pipeline per repository.
2. **Detect, do not guess.** The lockfile picks `{package manager}` and the cache key. The runtime version comes from the project's pinned version file or manifest. Lint, `{test command}` and build come from the manifest's scripts. Two lockfiles, several languages or a monorepo: ask which and where the commands run.
3. **Pick the platform** from the hosting of the remote. Ask if unclear.
4. **Run every command** from a clean clone with a strict install from the lockfile. A missing script is a gap to report. Never add a placeholder step that prints and exits 0: it shows green for a check that never ran.
5. **Keep only gates that pass now.** List each failing one with its error and leave it out, or fix it as a separate agreed change. Do not mark it allowed to fail.
6. **Draft the file.** Checkout, runtime setup with dependency cache, strict install, then lint, test and build as separate steps. Trigger on pushes to `{default branch}` (read the real name) and on change requests. Use <<item:ci-pipeline-starter>> for the skeleton.
7. **Harden it.** Read-only token permissions, no secret values in the file, third-party steps pinned to versions taken from their current docs. List each secret name the run needs and where the user sets it.
8. **Show the whole file** and every other change. Write after approval, then parse it for syntax.
9. **Push after a separate yes** that covers a new branch, its change request (which starts the run), fix pushes to that branch and the break test below. Watch the run, read the log of any failure, fix the cause and repeat. Once green, break one check on purpose on a throwaway branch with its own change request, see the run go red, then close it unmerged and delete that branch. Merge the pipeline only when its run is green. Also print the required-check setting that protects `{default branch}`.
10. **Add one optimisation later, with a reason.** Split jobs when a run passes about 10 minutes. Add a version matrix only for versions you really support.

Deployment is not part of this run. When it comes: staging first, production behind manual approval, the built artifact deployed, a written rollback step.

## Stops

- The proposed file is turned down, or the push gets no yes.
- No command in the project can fail on a real mistake: report that first, a pipeline would only decorate it.
- Tests need a database or service the runner lacks and none can be added: report it, do not drop the tests silently.
- The same failure survives three fix attempts.

## Done means

- A green run on the hosting service for the pushed commit, with the test step's own output showing tests ran.
- A red run seen for the deliberately broken check, and the throwaway branch discarded.
- Without a remote run, say "not yet run remotely"; a local pass is not the same.
- Gates left out and secrets still to set are listed.
- Lasting project facts, such as the real commands, are offered at wrap-up.

## Failure modes

- A pipeline copied from another ecosystem.
- A cache key without the lockfile, so stale dependencies pass.
- Green locally only because of untracked files or global tools.
- A path or branch filter skips every job and the run still looks green.
- Zero tests collected and exit code 0: check the count.
