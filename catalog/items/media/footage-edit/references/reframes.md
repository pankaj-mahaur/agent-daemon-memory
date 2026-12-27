# Reframes

Read when: the output aspect differs from the source.

## Crops from a landscape source

Filter values to pass after `-vf`, for a source wider than the target. Vertical 9:16, then square 1:1, centred:

```text
scale=-2:1920,crop=1080:1920
scale=-2:1080,crop=1080:1080
```

## Move the window

The crop filter takes a third and fourth value for the left and top edge. For a subject at the left third, start the window there:

```text
crop=ih*9/16:ih:iw/3-ow/2:0,scale=1080:1920
```

## Check

- Extract one still per segment before rendering all of them.
- On-screen text or slides wider than the window: stack them above the speaker or fit the whole frame over a blurred background, do not crop.
- Keep captions and faces clear of the areas the platform covers with its own buttons; take those margins from the platform's current guide.
- A crop from 1920x1080 to vertical keeps about 608 px of width and upscales it. Look for softness.
