"""Reads script.json aloud with the free Kokoro voice and writes voice.wav + times.js.
Usage: python voice.py <folder holding kokoro-v1.0.onnx and voices-v1.0.bin> <output folder>"""
import json, sys, pathlib
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

here, models, out = pathlib.Path(__file__).parent, pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
voice, RATE = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin")), 24000
scenes, track, now = [], [], 0.0

def put(a):
    global now
    track.append(a.astype(np.float32)); now += len(a) / RATE
def quiet(s): put(np.zeros(int(s * RATE)))
def chime():
    # Two soft notes as each new part arrives.
    t = np.arange(int(0.9 * RATE)) / RATE; a = np.zeros(len(t))
    for start, hz in ((0, 523.25), (0.13, 783.99)):
        u = np.clip(t - start, 0, None); a += 0.07 * np.sin(2 * np.pi * hz * u) * np.exp(-6 * u) * (1 - np.exp(-200 * u))
    put(a)

for s in json.loads((here / "script.json").read_text()):
    begin, lines = now, []
    chime()
    for k, text in enumerate(s["say"] + ([s["like"]] if "like" in s else [])):
        a, _ = voice.create(text, voice="af_heart", speed=0.93, lang="en-us")
        loud = np.where(np.abs(a) > 0.01)[0]; a = a[max(0, loud[0] - 600): loud[-1] + 2400]
        if "like" in s and k == len(s["say"]): quiet(0.25)
        lines.append({"text": text, "from": round(now, 3), "to": round(now + len(a) / RATE, 3)})
        put(a); quiet(0.4)
    quiet(1.6 if s["id"] == "end" else 0.5)
    scenes.append({"id": s["id"], "from": round(begin, 3), "to": round(now, 3), "lines": lines})
a = np.concatenate(track); sf.write(out / "voice.wav", a / np.abs(a).max() * 0.89, RATE)
(out / "times.js").write_text("window.TIMES = " + json.dumps(scenes) + ";\n")
print(f"{now:.1f} seconds")
