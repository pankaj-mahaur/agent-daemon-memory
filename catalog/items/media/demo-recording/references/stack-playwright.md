# Recording with Playwright

Read when: the script uses Playwright.

Checked against the Playwright video guide on 2026-12-24.

- Pass `recordVideo` with `dir` and `size` when creating the context, and set the viewport to the same size. Without a size, the video is the viewport scaled down to fit 800 by 800.
- The file is written when the context closes, so await the close before touching it.
- Output is webm under a generated name. Each page has its own video; get its path from the page's video object.
- Keep the rehearse switch on the command line, so one script serves both runs.

Convert with ffmpeg. The H.264 line needs an even width and height, so keep the viewport even. For a gif, shrink the mp4, build a palette from the small copy, then apply it:

```text
ffmpeg -i take.webm -c:v libx264 -crf 23 -pix_fmt yuv420p take.mp4
ffmpeg -i take.mp4 -vf "fps=12,scale=960:-2:flags=lanczos" small.mp4
ffmpeg -i small.mp4 -vf palettegen palette.png
ffmpeg -i small.mp4 -i palette.png -lavfi paletteuse take.gif
```
