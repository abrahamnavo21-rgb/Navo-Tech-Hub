# Computer vision video maker

Turns a talking-to-camera video into a computer vision video. It finds the
person, tracks 478 face points, eyes, blinks, head turn and shoulders in every
frame, and can show an illustration of the inside of the body that follows them.

Everything runs on your computer. The video is not uploaded.

## Use it
Needs Python 3.10+ and [ffmpeg](https://ffmpeg.org).

```
cd vision
pip install -r requirements.txt
python vision.py me.mp4 out.mp4 --captions me.srt --inside 17 28 --scan 28 33.6
```

| Option | What it does |
|---|---|
| `--captions me.srt` | shows subtitles from an `.srt` file |
| `--inside 17 28` | shows inside the body between these seconds |
| `--scan 28 33.6` | then shows it only through a moving scanner window |
| `--cache me.npz` | keeps the tracking results, so the next run is faster |
| `--still 20` | saves one picture at second 20 instead of the video |

The first run downloads three small Google MediaPipe models into `models/`.
On Linux without a desktop, also run `apt install libegl1 libgles2`.

## Good to know
- The organs are a drawing placed using the shoulders. They are not a scan and
  say nothing about the person's health.
- It works best with one person facing the camera, shoulders visible.
- To change the drawing, edit `art/make_art.py`, run it, then run
  `node art/render_art.js`.
- Videos, subtitles and tracking results are ignored by git, so personal
  recordings are not published with the website.
