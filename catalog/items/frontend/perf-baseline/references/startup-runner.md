# Startup and memory runner

Read when: the target is how long a server or command-line program takes to start, or how much memory it uses.

## A server

Set `START_CMD` to the command that runs the production build and `READY_URL` to an address that answers once it is ready. Name the program itself, not a package script or wrapper, so that the process measured is the app. The block refuses to run if something already answers or the folder exists.

```text
(
  [ -n "$START_CMD" ] && [ -n "$READY_URL" ] || exit 1
  DIR=.perf-baselines/raw/app-before
  mkdir -p .perf-baselines/raw || exit 1
  mkdir "$DIR" || exit 1
  for i in 1 2 3 4 5; do
    curl -sf -o /dev/null "$READY_URL" && exit 1
    start=$(date +%s%N)
    $START_CMD > "$DIR/start-$i.log" 2>&1 &
    pid=$!
    n=0
    until curl -sf -o /dev/null "$READY_URL"; do
      n=$((n+1))
      if [ "$n" -gt 600 ] || ! kill -0 "$pid"; then kill "$pid"; exit 1; fi
      sleep 0.1
    done
    ms=$(( ($(date +%s%N) - start) / 1000000 ))
    echo "$ms ms, $(ps -o rss= -p "$pid") KB" >> "$DIR/startup.txt"
    kill "$pid"; wait "$pid" || true
  done
)
```

## A command that exits

GNU time prints elapsed seconds and peak resident memory. Run it 5 times with the same input. On macOS use `/usr/bin/time -l` instead, which reports memory in bytes.

```text
/usr/bin/time -f "%e s %M KB" <command>
```

## Read the numbers

- The poll interval limits the startup figure to about a tenth of a second.
- The server figure is resident memory just after it is ready. For memory under load, read it again the same way during the same load on both sides.
- Child processes are not included. If the app starts workers, add up each process.
- The nanosecond clock needs GNU date.
