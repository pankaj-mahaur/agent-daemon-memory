# MoviePy 2.x build script

Read when: writing the build script or drawing text images.

## Text to a transparent PNG

```python
from PIL import Image, ImageDraw, ImageFont

def text_png(text, font_path, size, colour, out):
    font = ImageFont.truetype(font_path, size)
    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    left, top, right, bottom = probe.textbbox((0, 0), text, font=font)
    pad = max(20, size // 4)
    box = (int(right - left) + 2 * pad, int(bottom - top) + 2 * pad)
    img = Image.new("RGBA", box)
    ImageDraw.Draw(img).text((pad - left, pad - top), text, font=font, fill=colour)
    img.save(out)
    return out
```

## One script, timed from the voice

```python
from moviepy import (AudioFileClip, ColorClip, CompositeAudioClip,
                     CompositeVideoClip, ImageClip, VideoFileClip)

SIZE, FPS = (1920, 1080), 30
SCENES = [("scene1.mp4", "voice1.wav", "title1.png")]

start, layers, voices = 0.0, [], []
for video, voice, title in SCENES:
    speech = AudioFileClip(voice)
    length = speech.duration + 0.5
    back = VideoFileClip(video).without_audio().resized(SIZE).with_duration(length)
    tint = ColorClip(SIZE, color=(0, 0, 0)).with_opacity(0.55).with_duration(length)
    text = ImageClip(title).with_duration(length).with_position(("center", 0.72), relative=True)
    layers += [clip.with_start(start) for clip in (back, tint, text)]
    voices.append(speech.with_start(start))
    start += length
film = CompositeVideoClip(layers, size=SIZE).with_audio(CompositeAudioClip(voices))
film.write_videofile("out.mp4", fps=FPS, codec="libx264", audio_codec="aac")
```

The background must have the target aspect ratio and last at least as long as its voice.
