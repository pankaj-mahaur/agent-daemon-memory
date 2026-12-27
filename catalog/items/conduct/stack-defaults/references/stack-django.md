# Django defaults

Read when: the chosen stack is Django.

Checked 2026-12-24.

- Every list in a template handles the empty case with the empty clause of the for tag.
- Forms show both field errors and non-field errors.
- Provide 404 and 500 templates. Keep the 500 template self-contained, so it renders when other things are broken.
- Debug is off in production.
- Before a release, run the deploy check with production settings and deal with each warning:

```text
python manage.py check --deploy
```

Based on the Django documentation on built-in template tags and the deployment checklist.
