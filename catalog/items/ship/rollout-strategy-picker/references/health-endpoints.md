# Health endpoints

Read when: a health check is being defined.

## Three probes

| Probe | Answers | Rule |
|---|---|---|
| Liveness | Is the process stuck? | Never check dependencies, or a database outage restarts every instance |
| Readiness | May it get traffic now? | Check what this instance needs; answer 503 when not. A shared dependency failing should not remove all instances |
| Startup | Has slow boot finished? | Budget is failure threshold times period, for example 30 by 5 seconds gives 150 seconds |

## Response

- Return status, the version or commit, and for readiness one result per dependency.
- Give every dependency check a timeout.
- Keep detailed output internal.
