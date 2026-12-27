# Async errors

Read when: tasks run concurrently or in the background.

- Every task you start is either awaited or given an explicit failure handler.
- A fail-fast group wait reports the first error but may leave the other tasks running. Check what your runtime does, and cancel them if their work should stop.
- When every result matters, use the form that waits for all and reports each outcome, then handle the failures one by one.
- A last-resort handler for unhandled errors logs and exits. It is not recovery: the process state is unknown.
- A background job needs somewhere its failure is read: a status record, a queue, an alert.
