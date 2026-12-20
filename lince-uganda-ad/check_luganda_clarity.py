import os, hashlib, torch, numpy as np, subprocess, io
import scipy.io.wavfile as wf
from transformers import Wav2Vec2ForCTC, AutoProcessor
import make_video as mv
proc = AutoProcessor.from_pretrained("facebook/mms-1b-all", target_lang="lug")
m = Wav2Vec2ForCTC.from_pretrained("facebook/mms-1b-all", target_lang="lug", ignore_mismatched_sizes=True)
for sp, sc, tx, ex in mv.SCRIPT:
    if not ex.get("lg"): continue
    wav = os.path.join(mv.AUD, hashlib.md5((sp + tx + ex.get("say", "") + str(mv.LG_PITCH.get(sp)) + str(ex.get("seed", 0))).encode()).hexdigest()[:12] + ".wav")
    raw = subprocess.run(["ffmpeg","-loglevel","error","-i",wav,"-ar","16000","-ac","1","-f","s16le","-"],capture_output=True).stdout
    a = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    with torch.no_grad():
        ids = m(**proc(a, sampling_rate=16000, return_tensors="pt")).logits.argmax(-1)[0]
    print(f"{sp:6} SAID : {ex['say']}\n       HEARD: {proc.decode(ids)}\n")
