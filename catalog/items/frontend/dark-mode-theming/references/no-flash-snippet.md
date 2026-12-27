# Pre-paint theme script

Read when: the user's theme choice is stored on the device and the page must not flash.

## Script

Inline it in the head, before the stylesheets finish painting. Storage can throw, so read it inside `try`.

```js
(function () {
  var choice = null;
  try {
    choice = localStorage.getItem('theme');
  } catch (e) {}
  var dark = choice === 'dark' ||
    (choice !== 'light' &&
      matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
})();
```

## Notes

- Use the same storage key and class name as the switch in your interface.
- For an attribute switch, set the attribute in place of the class.
