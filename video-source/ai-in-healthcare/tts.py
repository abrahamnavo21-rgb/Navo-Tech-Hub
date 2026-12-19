import json, sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
D="/tmp/claude-0/s/438758095039/scratchpad/"
k=Kokoro(D+"tts/kokoro-v1.0.onnx", D+"tts/voices-v1.0.bin")
lines=[
 ("hook","Hospitals are running out of time."),
 ("hook2","Every day, more patients arrive needing answers."),
 ("records","Doctors and nurses search through endless records to find them."),
 ("ai","Artificial intelligence is changing that story."),
 ("imaging","It reads X-rays and scans in seconds, and flags early signs a doctor might miss."),
 ("warning","It watches vital signs, and warns nurses before a patient's condition gets worse."),
 ("surgery","It helps surgeons guide robotic tools with greater precision."),
 ("history","It pulls a patient's full history into one clear view."),
 ("drugs","It speeds up the search for new medicines."),
 ("planning","It predicts busy days, so hospitals can plan beds and staff."),
 ("remote","Smart wearables let doctors care for patients at home."),
 ("assistant","Virtual assistants answer patients' questions at any hour."),
 ("admin","And it handles the paperwork, so carers can care."),
 ("human","AI does not replace doctors. It gives them time back for their patients."),
 ("end","That is the future of healthcare."),
]
voice=sys.argv[1] if len(sys.argv)>1 else "af_heart"
out=[]
for key,text in lines:
    s,sr=k.create(text, voice=voice, speed=0.95, lang="en-us")
    sf.write(D+f"build/a_{key}.wav", s, sr)
    out.append({"key":key,"text":text,"dur":len(s)/sr})
    print(key, round(len(s)/sr,2))
json.dump(out, open(D+"build/lines.json","w"), indent=1)
