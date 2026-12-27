# Serverless GPU: RunPod

Read when: the GPU provider is RunPod.

Checked against docs.runpod.io on 2026-12-24; confirm before relying on a figure.

## Handler

- The job arrives as a dict; the caller's data is under its `input` key.
- Register the handler with `runpod.serverless.start` at the end of the file.
- A raised exception marks the job `FAILED`. You can also return an object with an `error` field.
- The return value must be JSON serialisable.

## Calling

- Submit with the endpoint's `run` operation, then poll its `status` operation with the job id. Treat `FAILED`, `CANCELLED` and `TIMED_OUT` as final, not only `COMPLETED`.
- Results of `run` are kept for 30 minutes after completion; `runsync` results for much less. Store them yourself.
- Default execution timeout is 10 minutes. Default time-to-live is 24 hours; it starts at submission and covers queue time and execution time. If it expires while a job runs, the job is removed and status checks return 404.

## Weights

- A network volume appears at `/runpod-volume` in serverless workers.
- Several workers writing the same file there can corrupt it. Fill the volume first, then only read.
- Volumes live in one data centre; copies in others do not sync.

## Settings

- Set environment variables on the endpoint or its template, not in the image.
- Copy the endpoint id, not the template id.
