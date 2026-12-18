# Generates the narration with the local Kokoro voice model and writes per-line timings.
# Usage: python3 narration.py <model.onnx> <voices.bin>
import json, sys, os
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

LINES = [
    "Meet Abraham Abdullah Navo, head of operations at a company of fifty people.",
    "Every morning, fifty reports arrive in Abraham's inbox: from sales, finance, I.T., and customer support.",
    "Reading and answering every one of them used to take up most of the week.",
    "Today, an AI assistant reads all fifty reports in just a few minutes.",
    "It creates a one-page summary, and highlights what needs attention today.",
    "For routine updates, it drafts the replies. Abraham reviews each one, makes a quick edit, and sends.",
    "Beyond the office, the same assistant plans the day, translates a message from a supplier, and keeps every task on track.",
    "AI doesn't replace Abraham. It gives back time, to think, to decide, and to lead the team.",
]
VOICE, SPEED, SR = "bm_george", 0.95, 24000
LEAD, GAP, TAIL = 0.6, 0.55, 4.0  # seconds of silence: before first line, between lines, after last

here = os.path.dirname(os.path.abspath(__file__))
k = Kokoro(sys.argv[1], sys.argv[2])
parts, timings, t = [np.zeros(int(LEAD * SR), np.float32)], [], LEAD
for line in LINES:
    audio, sr = k.create(line, voice=VOICE, speed=SPEED, lang="en-gb")
    dur = len(audio) / sr
    timings.append({"text": line.replace("I.T.", "IT"), "start": round(t, 3), "end": round(t + dur, 3)})
    parts += [audio.astype(np.float32), np.zeros(int(GAP * SR), np.float32)]
    t += dur + GAP
parts.append(np.zeros(int((TAIL - GAP) * SR), np.float32))
full = np.concatenate(parts)
sf.write(os.path.join(here, "narration.wav"), full, SR)
json.dump({"total": round(len(full) / SR, 3), "lines": timings}, open(os.path.join(here, "timings.json"), "w"), indent=1)
print(json.dumps(timings, indent=1), "\ntotal", len(full) / SR)
