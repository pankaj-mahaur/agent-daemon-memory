# Citation stream filter

Read when: writing or fixing citation markers and source cards.

A marker such as `[3]` can arrive split across tokens, so filtering token by token fails.

- On an opening bracket, hold text until you know whether it is a marker.
- Drop numbers outside the range of sources you sent.
- Renumber in the order first cited, and keep that map on the server.
- Leave links and ordinary bracketed text untouched.
- Decide how grouped and nested brackets behave, and test them.
- Flush what is held when the stream ends.
- Send a source card after its marker has appeared, never as a list up front.

Test by feeding the same text split at random points; the output must be identical every time.
