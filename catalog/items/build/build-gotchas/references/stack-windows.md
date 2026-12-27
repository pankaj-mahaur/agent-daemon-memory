# Windows notes

Read when: the failure is on Windows only.

- A background server task can stop while its `node` child keeps the port. In PowerShell, find the process first, read its command line, then stop only that process:

```text
Get-NetTCPConnection -LocalPort <port> | Select-Object OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId=<pid>" | Select-Object CommandLine
Stop-Process -Id <pid>
```

- An open file generally cannot be deleted, so close handles before cleanup.
