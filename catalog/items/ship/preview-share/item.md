---
name: preview-share
description: "Use when someone wants to see or try the app or website running: start it locally, view it on a phone, or share a demo link, tunnel or zip. Opens what will be shared first and states its limits."
---
# Preview and share

A link is finished when you have opened it yourself and seen the change.

## When to use

- Someone wants to look at the work in a browser or on a phone.
- A link or a static bundle has to go to a client or colleague.
- The dev server will not start, the port is taken, or a server may already be running.

## Not for

- Deploying to a shared or production environment.
- Long background jobs that are not serving anything to look at.
- Automated browser test suites.

## Steps

1. Check what already runs. Find the listener by port, not by memory or process name: on Linux or macOS `lsof -nP -iTCP:<port> -sTCP:LISTEN`, in PowerShell `Get-NetTCPConnection -LocalPort <port> -State Listen`.
2. If it serves this checkout and branch, reuse it. If something else holds the port, say what it is. Stop it only if you started it or the user says so; otherwise take another port and name it.
3. Start the server with the project's own script, in the background, with its output in a log file.
4. Confirm that it bound. Request the page and read the body for something only this work has. A started process proves nothing: if your server failed to bind, the old one still answers.
5. Choose the build. Use the dev server to iterate. For anything that will be judged, or any speed question, use a production build and say so.
6. Share in the narrowest way that works.

| Viewer | Way | Check before sending |
|---|---|---|
| You | localhost | the changed path works |
| Phone on the same network | machine's network address and port | the server listens on all interfaces, and the firewall lets it through |
| Someone outside | tunnel | open the public link and click through the change |
| Offline hand-off | static build zipped | unzip into an empty folder and open it |

7. Through a tunnel, test sign-in redirects, live connections (websockets), animations, and any address written into the code as localhost. These break there while working locally. Some dev servers also refuse an unknown host name until it is allowed in their config.
8. Send the link with its limits in one line: build type, branch, how long it stays up, and whether data is seeded or real.
9. When the viewing is over, stop what you started. If something must stay up, list the process id, port and link.

## Stops

- A tunnel makes your machine public. Get a yes before opening one, especially with real data, no sign-in or a debug mode that shows internals.
- A process you did not start holds the port: ask before stopping it, and never stop by a name pattern.
- Resetting or reseeding a database happens only on request. Say what will be wiped before you run it.

## Done means

- The exact link or zip was opened and showed the change.
- The user has the link with its limits.
- Everything you started is stopped or listed.

## Failure modes

- "Server started" is reported but no page was ever requested.
- A second server starts beside the first and both write to the same build folder.
- The tunnel link is sent unopened and shows a blocked-host page.
- The zip needs a server for some feature and nobody was told.
- A public tunnel is left running overnight.

## Project add-on

Empty by default. A project can record its start and build scripts, ports and tunnel command.
