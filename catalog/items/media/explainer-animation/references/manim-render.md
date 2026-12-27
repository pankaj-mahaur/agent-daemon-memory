# Manim render settings

Read when: the toolkit is Manim (the Community edition).

Checked against the Community documentation on 2026-12-24.

| Flag | Output | Use it for |
|---|---|---|
| `-ql` | 854x480, 15 fps | smoke render and story passes |
| `-qm` | 1280x720, 30 fps | timing review |
| `-qh` | 1920x1080, 60 fps | final landscape |
| `-qk` | 3840x2160, 60 fps | only when 4K is asked for |
| `-s` | last frame as PNG | layout check and poster candidate |

```text
manim -ql scenes.py SceneOne
manim -sqh scenes.py SceneOne
```

- One class per row of the scene table, so one scene can be re-rendered alone.
- Vertical output needs its own frame size in the configuration; the quality flags above are landscape.
- A 15 fps preview hides stutter. Watch one full-rate render before you deliver.
