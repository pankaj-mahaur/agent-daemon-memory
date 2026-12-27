# Jest notes

Read when: the tests run under Jest.

- A precaution for date or time code: do not let tests lean on the machine's zone. Set the time zone in the environment of the test process, and run the suite once per zone. In a POSIX shell:

```text
TZ=UTC npx jest
TZ=Asia/Tokyo npx jest
```

- When one file times out in a full run, run that path alone before raising any timeout.
- Fewer workers (`--maxWorkers`) shows whether load is the cause.
