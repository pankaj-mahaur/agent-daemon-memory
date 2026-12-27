# Visual check matrix

Read when: a visual note involves zoom, a phone, an empty screen or something a screenshot cannot show.

## Browser zoom

Something centred at 100 percent can drift at another zoom. When the note mentions zoom or a shifting line, check 70, 80, 90, 100, 110 and 120 percent, not only the one reported.

## Widths and states

- The screenshot's width first, then one narrow (phone) and one wide.
- The state in the picture: hover, focus, open menu, scrolled, long text, empty list.

## Stale assets

Reload without cache before judging. If the old look remains, check that the served file is the new one.

## Real phone

Emulation misses touch behaviour and on-screen bars and keyboards. For those, ask the user to open the running page on their phone and report what they see. Give an address the phone can reach, such as the computer's address on the same network or a temporary preview link; a local-only address will not open there. Ask before exposing the page outside the network, and close the link afterwards.

## Empty screens

A layout with no data cannot be judged. Add temporary demo data only in a local or test data store, never in a shared or live one. Mark it where it is added, show the result, then remove it and check the screen is back to its real state.
