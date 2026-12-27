# Process and port commands

Read when: you need to see which process answers on a port, since when, or to stop it.

Replace the angle-bracket words. Stop nothing before the user has agreed.

## Linux and macOS

```text
lsof -nP -iTCP:<port> -sTCP:LISTEN
ps -p <pid> -o pid,ppid,lstart,command
ps -ef | grep <server-name>
ls -l <env-file>
kill <pid>
```

Without the right permissions, `lsof` may not show another user's process. Check the parent id: stopping only a reload parent or only a child can leave the other one holding the port.

## Windows PowerShell

```text
Get-NetTCPConnection -LocalPort <port> -State Listen | Select-Object OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId=<pid>" | Select-Object ProcessId,ParentProcessId,CreationDate,CommandLine
(Get-Item <env-file>).LastWriteTime
Stop-Process -Id <pid>
```

Use `Get-CimInstance` in place of the deprecated `wmic` tool.

## Containers

```text
docker ps
docker compose ps
podman ps
```

Read the published ports column. A published port and a local server on the same number are two candidates for one request.

## Health path

```text
curl -s -o <null-device> -w "%{response_code}" <base-url>/<health-path>
```

The base URL is the local address of the server, with its port. The null device is `/dev/null`, or `NUL` in PowerShell, where you type `curl.exe`. A printed `000` means no HTTP answer. The local host name may resolve to the IPv4 or the IPv6 loopback: add `-4` or `-6` to try each.
