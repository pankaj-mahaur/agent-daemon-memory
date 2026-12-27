# Web bug classes

Read when: the slice is part of a web application.

These two add to the shared classes in <<item:bug-class-catalog>>.

| Class | Look for | Consequence | Fix |
|---|---|---|---|
| Request per keystroke | an input handler that calls the server with no debounce | needless load, and replies that arrive out of order show results for older text | debounce, and cancel or ignore the earlier request |
| Export traps | cells starting with =, +, -, @, tab or carriage return; no UTF-8 byte order mark; bare line feeds; object URLs never revoked; raw set exported instead of the filtered one | a cell runs as a formula, text is garbled in spreadsheet apps, memory leaks, or the file holds rows the user filtered out | prefix such cells with a quote, add the byte order mark, use CRLF, revoke the URL, export what is filtered |
