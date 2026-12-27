---
name: serverless-gpu-ops
description: "Use when putting a model on serverless GPU workers or adding a job type that feeds them: handler, image, endpoint settings, idempotent queue worker, and a smoke test that proves real output."
---
# Serverless GPU ops

Two halves: the GPU worker that runs the model, and the queue side that submits to it. Ship them against one shared payload contract.

## When to use

- A model has to run on GPU workers that scale to zero.
- A new job type has to go from your app through a queue to a GPU or CPU worker.
- Jobs hang, run twice, or "succeed" with no usable output.

## Not for

- Training runs or multi-GPU jobs that need a long-lived rented machine.
- Deciding whether to spend, and stopping what bills: use <<item:spend-guard>>.
- Background jobs with no GPU service behind them: a plain job-queue recipe is enough.

## Steps

Stack notes, read only the one that applies:

| Stack | File |
|---|---|
| GPU provider | Read when: you need one provider's handler, API and volume details. `references/provider-runpod.md` |
| TypeScript queue | Read when: the queue library is the one named in the file. `references/queue-bullmq.md` |

### Worker side

1. Start from the model's official inference script and run it once on a sample input. Do not rebuild the pipeline from memory.
2. Write the handler as: read input, fetch files by storage key, run the model, upload the result, return the output key. Keys in, keys out; no media bytes in the payload. Return the output key on every success.
3. Load the model once, outside the handler, so warm workers reuse it.
4. Let a failure fail the job: raise, or return the provider's error field. A caught exception that returns a normal result is recorded as success.
5. Write inputs and outputs to a per-job temporary folder and delete it at the end; a warm worker keeps its disk.
6. Build the image on a CUDA base that matches the torch wheels. Pin torch, its CUDA build and every direct dependency to the versions the model was tested with. Build for the architecture of the GPU hosts (usually amd64).
7. Choose where weights live: in the image (bigger pull, no download at start) or on a shared volume (slim image, the endpoint is tied to where the volume is). Never download them on every cold start.
8. Put storage and API secrets in the endpoint settings, not in the image or the repository.

### Endpoint

9. Push the image with a new tag per build, or refer to it by digest. Make the registry readable by the provider, or store pull credentials there. Then create the endpoint from that image.
10. Set minimum workers to 0 and a maximum you can afford. Choose the smallest GPU whose memory holds the model at your largest input.
11. Set the execution timeout above your slowest real job. Set the queue time-to-live above the longest wait you accept plus that slowest run: some providers count both and drop a running job. Default limits can kill a long job.

### Queue side

12. Define each job type's payload schema once, shared by sender and worker. Make the type-to-schema map exhaustive so a missing job type fails the type check.
13. Add the job type everywhere it is listed: database enum (with its migration), schema map, queue name, worker registration.
14. Make the handler idempotent, keyed on the queue job id. Keep a durable job row: mark it running at start and succeeded or failed at the end; if it is already succeeded, return the stored output.
15. Save the provider's request id on that row as soon as you submit, and build the output key from the queue job id. A retried or restarted queue job that resubmits pays for the GPU twice, so a retry acts on what the row holds:
    - Saved id, still queued or running: keep polling.
    - Saved id, completed or no longer known: look for the output key in storage first; submit again only if the provider has no result either.
    - Saved id, failed: submit again, within the queue's attempt limit.
    - Running with no id: check storage and the provider's request history. If neither settles it, stop for a person before resubmitting.
16. Write the result to your own storage and database. Providers keep job results only for a short time.
17. Set queue concurrency by where the GPU is: 1 when it is in the worker process; for a remote endpoint, a total across processes no higher than the endpoint's maximum workers.
18. Keep a mock mode that stays on until every endpoint setting is present, so a half-configured environment never calls a live endpoint.

### Smoke test

19. Unit test the handler with a fake model, then run the image once on a GPU if you have one.
20. Send one real job end to end, after a yes for the spend. Check the provider shows it completed, the output key exists in storage, the file opens, and the job row says succeeded.

## Stops

- No GPU spend without a yes for that run.
- Stop if the payload contract differs between sender and worker.
- Stop if a secret is in the image, the repository or a log: rotate it first.

## Done means

- One real job produced a file that opens, and the job row and the provider agree.
- A second delivery of the same queue job returns the stored result without new GPU time.
- Minimum workers, maximum workers and timeouts are written down.

## Failure modes

| Symptom | Likely cause | Fix |
|---|---|---|
| Submit returns 404 | wrong endpoint id, or another object's id copied | copy the id of the endpoint |
| Workers never start, image pull error | private registry with no credentials there, or wrong image name or tag | store the credentials, or correct the reference |
| Stays queued | no free GPU of that class, account limit, or workers failing to start | read worker logs, allow a second GPU class |
| Missing module at run time | dependency not in the image | add it, pin it, rebuild |
| Worker starts then exits | handler never registered with the provider's start call | add the start call |
| Storage object not found | job queued before the upload finished, or key built differently | queue after upload; build keys in one place |
| Out of GPU memory | GPU too small for the largest input | cap input size or use a larger class |
| Worked yesterday, not today | a reused image tag or unpinned dependency | use a new tag per build and pin |
