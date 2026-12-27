# Linux with systemd

Read when: a process crashed or vanished on Linux.

Core dumps handled by systemd-coredump are read with coredumpctl.

```text
coredumpctl list
coredumpctl info <pid or executable path>
coredumpctl debug <pid>
coredumpctl dump <pid> --output=<private file>
```

- The list can show a crash whose dump file is already removed: check the COREFILE column (present, missing, truncated, error).
- Without extra rights you usually see only your own processes' dumps.
- The kernel cuts process names to 15 characters, so match on the executable path.
- Kill messages for memory are in the kernel log and the journal.
- In gdb, "thread apply all bt" prints every thread. A debuginfod server, where your distribution runs one, can supply missing symbols.
