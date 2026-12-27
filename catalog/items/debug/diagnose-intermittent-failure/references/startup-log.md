# Startup log line for a repeat flap

Read when: the wrong answer came back after a clean restart and you must catch which process gives it.

Add one line at startup that prints the process id, the start time and the boot-time value of the flags in question. Log only values that are not secrets. Do not add this on the first occurrence.

## Where the line goes

| Server | Place |
|---|---|
| Python web framework | the startup or lifespan hook |
| Node server | the listen callback |
| Go or another compiled service | the main function, after config is loaded |

## Line shape

```text
boot pid=<pid> started=<time> <flag-name>=<value>
```

## Health endpoint variant

A development health endpoint can return the same three facts, so one request names the process that answered it. Keep it off public deployments or behind sign-in.

Remove the line or field, or keep it on purpose and say so, once the cause is found.
