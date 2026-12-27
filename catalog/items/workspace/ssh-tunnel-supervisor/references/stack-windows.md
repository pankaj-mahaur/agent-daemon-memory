# Watcher on Windows

Read when: the client machine runs Windows.

Run your watcher script from a scheduled task at logon for your own user. Give it one switch parameter per mode (`-Open`, `-Status`, `-Stop`, `-Watch`); `-Watch` loops: probe, restore, sleep.

## Task action

The blank-window trap: with Windows Terminal as the default terminal, a hidden window style on PowerShell is ignored. The user closes the empty window, the watcher dies (task result `0xC000013A`) and the forward keeps running. Start it through `conhost.exe` in headless mode. This is the task's program and arguments, with SCRIPT as the full path:

```print
conhost.exe --headless powershell.exe -NoProfile -WindowStyle Hidden -File SCRIPT -Watch
```

Use a PowerShell installation that is yours and stable, not one bundled inside another application.

## Register the task

Check first that no task has this name (`Get-ScheduledTask -TaskName NAME`). Replace SCRIPT with the full path; the double quotes inside the single-quoted argument keep a path with spaces whole.

```print
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument '--headless powershell.exe -NoProfile -WindowStyle Hidden -File "SCRIPT" -Watch'
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName NAME -Action $action -Trigger $trigger -Settings $settings
```

## Task settings

- The default execution time limit is 72 hours, after which the watcher is stopped. Set it to unlimited (a zero time span).
- By default a task does not start on battery and stops when the machine switches to it. Allow both on a laptop.

## Find and stop the forward

```print
Get-NetTCPConnection -LocalPort LOCALPORT -State Listen
Get-CimInstance Win32_Process -Filter "ProcessId=PROCID" | Select-Object CommandLine
```

PROCID is the `OwningProcess` value from the first command. Only when the command line is `ssh` with this tunnel's forward:

```print
Stop-Process -Id PROCID
```

To suspend, stop the task first, confirm that no PowerShell process with `-Watch` remains, then stop the forward.

## Check and control

```print
Get-ScheduledTask -TaskName NAME
Get-ScheduledTaskInfo -TaskName NAME
Start-ScheduledTask -TaskName NAME
Stop-ScheduledTask -TaskName NAME
Get-Content STATEFILE
Get-Content LOGFILE -Tail 20
```

A healthy watcher is a PowerShell process whose command line has the watch switch and whose parent is `conhost`. The task state alone is not enough. Test across a real reboot, done by the user when ready.
