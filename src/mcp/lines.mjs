// Newline framing for the memory server's stdin, with the length cap held while the bytes arrive: readline buffers a whole line
// before it says anything, so a 100 MB line without a newline was held in memory first and refused after. Here a line that grows
// past `max` characters is dropped as it grows (its rest is skipped up to the next newline) and reported once.
//
//   createLineReader({ max, onLine(text), onTooLong() }) → { write(chunk: string), end() }

export function createLineReader({ max, onLine, onTooLong }) {
  let buf = "";
  let skipping = false; // inside a line that is already over the cap: everything up to its newline is thrown away
  const finish = () => {
    if (skipping) skipping = false;
    else {
      const line = buf.endsWith("\r") ? buf.slice(0, -1) : buf;
      if (line.trim()) onLine(line);
    }
    buf = "";
  };
  return {
    write(chunk) {
      let from = 0;
      for (;;) {
        const nl = chunk.indexOf("\n", from);
        const piece = chunk.slice(from, nl === -1 ? chunk.length : nl);
        if (!skipping) {
          if (buf.length + piece.length > max) {
            skipping = true;
            buf = "";
            onTooLong();
          } else buf += piece;
        }
        if (nl === -1) return;
        finish();
        from = nl + 1;
      }
    },
    end() {
      if (skipping || buf) finish();
    }
  };
}
