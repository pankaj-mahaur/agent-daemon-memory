# Streaming with server-sent events

Read when: a response is streamed to the client while it is produced.

## Contract

- One typed event list shared by server and client.
- A start event comes first. A done event comes last, also after an error event.
- Each event ends with a blank line.

## Server

- Send the event-stream content type and a cache header of no-cache, no-transform.
- Tell the reverse proxy not to buffer (for nginx, the X-Accel-Buffering header set to no), and turn off static caching of the route.
- Pass the client's abort signal to the upstream call. Without it you keep paying for output nobody reads.
- Save the result once, after the stream closes, without holding back done.
- Some serverless hosts stop work when the response closes. Use the host's documented way to run work after a response.

## Client

- The browser's EventSource can only send GET. For a POST, use fetch and read the body stream.
- A chunk can end mid-event. Keep the unfinished tail and parse only complete events.
- Parse each event inside its own error guard, so one bad event does not end the stream.
- Treat a user abort as its own case, not as an error.

## Check

Close the client halfway and confirm in the server log that the upstream call stopped. Then run through the proxy and confirm events arrive one by one.
