# How the engine video is made

The video films the same 3D engine as the page. Nothing here is needed to watch it.

| File | What it is |
|---|---|
| `script.json` | Every spoken line, and the example for each part |
| `voice.py` | Reads the script aloud (free Kokoro voice, runs on your computer) |
| `film.html`, `film.js` | Camera moves, titles and captions |
| `pictures.js` | The moving example drawings |
| `render.js` | Saves the frames as a video |

To make it again after changing the words (needs Node, Playwright, Python and ffmpeg):

```
pip install kokoro-onnx soundfile
# Put kokoro-v1.0.onnx and voices-v1.0.bin in a folder called work. Both are at
# https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
python voice.py work work
for i in 0 1 2 3; do node render.js work part $i 4 & done; wait
printf "file part%d.mp4\n" 0 1 2 3 > work/list.txt
ffmpeg -f concat -i work/list.txt -i work/voice.wav -c:v libx264 -crf 27 -c:a aac -b:a 128k -movflags +faststart engine-explained.mp4
```
