import json, math, os, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 720, 1280, 24
D = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(D, "audio"); os.makedirs(AUD, exist_ok=True)
VO = os.path.join(D, "voices")
OUT = "/home/user/Navo-Tech-Hub/lince-uganda-ad/LINCE_Uganda_Team_Ad.mp4"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
def F(s, b=True): return ImageFont.truetype(FB if b else FR, s)

NAVY, CORAL, GOLD, CREAM = (27, 42, 74), (233, 79, 100), (245, 183, 0), (250, 244, 236)
WHITE, BLACK = (255, 255, 255), (20, 20, 20)
UG_Y, UG_R = (252, 220, 4), (217, 0, 0)

VOICES = {"Maya": "en_GB-jenny_dioco-medium", "Favour": "en_US-amy-medium",
          "Faith": "en_US-hfc_female-medium", "Sarah": "en_US-lessac-medium"}
ROLES = {"Maya": "CEO", "Favour": "Sales Assistant", "Faith": "Manager", "Sarah": "Customer (example)"}
NAMECOL = {"Maya": (120, 170, 255), "Favour": CORAL, "Faith": GOLD, "Sarah": (31, 190, 190)}

# (speaker, scene, text, extra)
SCRIPT = [
 ("Maya", "title", "Mwasibye mutya! Tubaaniriza ku dduuka lya LINCE.", {"lg": True, "say": "Mwasibye mutya! Tubaaniriza ku dduuka lya Linse.", "en": "Good day! We welcome you to the LINCE shop."}),
 ("Maya", "title", "Welcome to LINCE Undergarments, here in Kampala, Uganda. Comfort you can feel, every day.", {}),
 ("Maya", "team", "Nze Maya, nkulira kampuni ya LINCE.", {"lg": True, "say": "Nze Maaya, nkulira kampuni ya Linse.", "en": "I am Maya, I head the LINCE company."}),
 ("Maya", "team", "I am Maya, the CEO of LINCE. Let me introduce our team.", {}),
 ("Favour", "floor", "Nze Favour. Nkuyamba okufuna sayizi ekutuukira.", {"lg": True, "say": "Nze Feeva. Nkuyamba okufuna sayizi ekutuukira.", "en": "I am Favour. I help you find the size that fits you."}),
 ("Favour", "floor", "Hello! I am Favour, the sales assistant. I welcome every customer, and I help them find the right fit.", {}),
 ("Faith", "stock", "Nze Faith. Nze maneja w'edduuka lino.", {"lg": True, "say": "Nze Feesi. Nze mmaneja w'edduuka lino.", "en": "I am Faith, the manager of this shop."}),
 ("Faith", "stock", "And I am Faith, the manager. I run the shop every day, and I make sure every size is counted and ready in stock.", {}),
 ("Maya", "steps", "So, how do we advertise a product? Step one: know your product. Step two: know your customer. Step three: share one clear message, everywhere they look.", {}),
 ("Favour", "product", "Here is a clear example. Our product: the LINCE everyday cotton pack. Our message: soft, comfortable, and made for every day.", {}),
 ("Maya", "channels", "We share it on WhatsApp status, on social media, and on a poster at the shop door. And we add an offer, for example: buy three, get one free.", {}),
 ("Sarah", "story1", "Mwasibye mutya! Nalabye ekirango kya LINCE ku WhatsApp. Mulina sayizi yange?", {"lg": True, "say": "Mwasibye mutya! Nalabye ekirango kya Linse ku Wasapu. Mulina sayizi yange?", "en": "Good day! I saw the LINCE advert on WhatsApp. Do you have my size?"}),
 ("Sarah", "story1", "Hello! I saw the LINCE advert on WhatsApp. Do you have my size?", {}),
 ("Favour", "story2", "Yee, tugirina. Sayizi yo ye medium.", {"lg": True, "seed": 1, "say": "Yee, tugirina. Sayizi yo ye midiamu.", "en": "Yes, we have it! Your size is medium."}),
 ("Favour", "story2", "Yes, welcome! Let me help you. Medium is your perfect fit.", {}),
 ("Faith", "story3", "Kye kino! Kiggya nnyo.", {"lg": True, "say": "Kye kino! Kiggya nnyo.", "en": "Here it is! Brand new."}),
 ("Faith", "story3", "Here is a fresh medium pack, straight from the store.", {}),
 ("Maya", "story4", "Webale nnyo okugula ewa LINCE! Buulirako ne mikwano gyo.", {"lg": True, "say": "Webale nnyo okugula ewa Linse! Buulirako ne mikwano gyo.", "en": "Thank you for buying at LINCE! Tell your friends too."}),
 ("Maya", "story4", "Thank you for shopping with LINCE! Buy three, and the fourth is free. Please tell a friend!", {}),
 ("Sarah", "story5", "Kirungi nnyo! Nja kubuulira ne mikwano gyange.", {"lg": True, "say": "Kirungi nnyo! Nja kubuulira ne mikwano gyange.", "en": "It is very good! I will tell my friends too."}),
 ("Sarah", "story5", "I will! I love it. Comfort starts here.", {}),
 ("Maya", "buyers", "Abaguzi baffe bonna bava wano nga basanyufu!", {"lg": True, "say": "Abaguzi baffe bonna bava wano nga basanyufu!", "en": "All our buyers leave here happy!"}),
 ("Maya", "buyers", "Every day, all kinds of buyers come to LINCE: fathers, mothers with their children, students, grandmothers, and friends shopping together. Everyone leaves happy.", {}),
 ("Maya", "end", "Mujje mutulabe ku LINCE, mu Kampala! Webale nnyo.", {"lg": True, "say": "Mujje mutulabe ku Linse, mu Kampala! Webale nnyo.", "en": "Come and see us at LINCE, in Kampala! Thank you very much."}),
 ("Maya", "end", "That is advertising: a clear message, a good offer, and a team ready to serve. LINCE Undergarments, Kampala. Comfort starts here!", {}),
]

# Luganda voice: Meta MMS-TTS (facebook/mms-tts-lug), pitch-shifted per character
LG_PITCH = {"Maya": 1.18, "Favour": 1.28, "Faith": 1.22, "Sarah": 1.32}
_lg = {}
def luganda_tts(text, wav, pitch, seed=0):
    import torch, scipy.io.wavfile as wf
    if not _lg:
        from transformers import VitsModel, AutoTokenizer
        _lg["m"] = VitsModel.from_pretrained("facebook/mms-tts-lug"); _lg["t"] = AutoTokenizer.from_pretrained("facebook/mms-tts-lug")
    torch.manual_seed(seed)
    _lg["m"].noise_scale = 0.4; _lg["m"].speaking_rate = 0.88
    with torch.no_grad():
        y = _lg["m"](**_lg["t"](text, return_tensors="pt")).waveform[0].numpy()
    raw = wav + ".raw.wav"
    wf.write(raw, _lg["m"].config.sampling_rate, (y / max(1e-6, abs(y).max()) * 0.8 * 32767).astype("int16"))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af",
                    f"rubberband=pitch={pitch}:formant=preserved,highpass=f=80,loudnorm=I=-16:TP=-1.5", "-ar", "22050", "-ac", "1", wav], check=True)
    os.remove(raw)

# ---------- audio ----------
segs = []
PAD = 0.45
for i, (sp, sc, tx, ex) in enumerate(SCRIPT):
    import hashlib
    wav = os.path.join(AUD, hashlib.md5((sp + tx + ex.get("say", "") + str(LG_PITCH.get(sp)) + str(ex.get("seed", 0))).encode()).hexdigest()[:12] + ".wav")
    if not os.path.exists(wav):
        if ex.get("lg"):
            luganda_tts(ex.get("say", tx), wav, LG_PITCH[sp], ex.get("seed", 0))
        else:
            subprocess.run(["piper", "-m", os.path.join(VO, VOICES[sp] + ".onnx"), "-f", wav,
                            "--length_scale", "1.05"], input=tx.encode(), check=True, capture_output=True)
    with wave.open(wav) as w:
        sr = w.getframerate(); data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    segs.append(dict(sp=sp, sc=sc, tx=tx, lg=ex.get("lg", False), en=ex.get("en", ""), data=data, sr=sr, dur=len(data) / sr + PAD))

SR = 22050
lead = 0.6
total = lead + sum(s["dur"] for s in segs) + 1.2
track = np.zeros(int(total * SR) + SR, dtype=np.float32)
t = lead
for s in segs:
    d = s["data"]
    if s["sr"] != SR:
        idx = np.linspace(0, len(d) - 1, int(len(d) * SR / s["sr"])); d = np.interp(idx, np.arange(len(d)), d)
    a = int(t * SR); track[a:a + len(d)] += d
    s["t0"] = t; s["t1"] = t + s["dur"]; s["speech_end"] = t + len(d) / SR
    t += s["dur"]
track = np.clip(track, -32767, 32767)
# soft background pad: gentle chord
tt = np.arange(len(track)) / SR
bg = sum(np.sin(2 * np.pi * f * tt) for f in (130.8, 164.8, 196.0, 261.6)) * 380
bg *= (0.6 + 0.4 * np.sin(2 * np.pi * tt / 8)) * np.minimum(1, tt / 2) * np.minimum(1, (tt[-1] - tt) / 2)
mix = np.clip(track + bg, -32767, 32767).astype(np.int16)
AUDIO = os.path.join(D, "mix.wav")
with wave.open(AUDIO, "w") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(mix.tobytes())

env = np.abs(track)
def amp(t):
    a = int(t * SR); b = a + SR // FPS
    if a >= len(env): return 0
    v = env[a:b].mean() / 4000
    return float(min(1, v))

def seg_at(t):
    for s in segs:
        if s["t0"] <= t < s["t1"]: return s
    return segs[-1] if t >= segs[-1]["t1"] else segs[0]

# ---------- drawing helpers ----------
def rr(d, box, r, fill, outline=None, width=1):
    d.rounded_rectangle([int(v) for v in box], radius=int(r), fill=fill, outline=outline, width=width)

def ctext(d, xy, text, font, fill, anchor="mm"):
    d.text(xy, text, font=font, fill=fill, anchor=anchor)

def flag(d, x, y, w, h):
    sh = h / 6
    cols = [BLACK, UG_Y, UG_R, BLACK, UG_Y, UG_R]
    for i, c in enumerate(cols):
        d.rectangle([x, y + i * sh, x + w, y + (i + 1) * sh], fill=c)
    r = h * 0.22
    d.ellipse([x + w / 2 - r, y + h / 2 - r, x + w / 2 + r, y + h / 2 + r], fill=WHITE)
    d.ellipse([x + w / 2 - r * .35, y + h / 2 - r * .6, x + w / 2 + r * .15, y + h / 2 - r * .1], fill=(120, 120, 120))

def wrap(text, font, maxw, d):
    words, lines, cur = text.split(), [], ""
    for wd in words:
        test = (cur + " " + wd).strip()
        if d.textlength(test, font=font) <= maxw: cur = test
        else: lines.append(cur); cur = wd
    if cur: lines.append(cur)
    return lines

def ease(x): x = max(0, min(1, x)); return 1 - (1 - x) ** 3

PEOPLE = {
 "Maya":  dict(skin=(107, 66, 38), outfit=NAVY, inner=WHITE, hair="afro", hc=(30, 20, 15)),
 "Favour": dict(skin=(123, 74, 45), outfit=CORAL, inner=CORAL, hair="bun", hc=(25, 18, 12)),
 "Faith": dict(skin=(92, 58, 33), outfit=GOLD, inner=WHITE, hair="wrap", hc=(30, 120, 70)),
 "Sarah": dict(skin=(138, 90, 59), outfit=(31, 162, 166), inner=(31, 162, 166), hair="braids", hc=(35, 25, 18)),
}

def person(d, name, cx, base, s, t, mouth=0.0, dim=False, label=True, hold_box=False):
    p = PEOPLE[name]
    k = 0.82 if dim else 1.0
    def c(col): return tuple(int(v * k + 235 * (1 - k)) for v in col)
    bob = math.sin(t * 9) * 3 * s * (1 if mouth > 0.05 else 0)
    base = base + bob
    skin, out = c(p["skin"]), c(p["outfit"])
    hx, hy, hr = cx, base - 420 * s, 72 * s
    # hair back
    if p["hair"] == "braids":
        for j in range(-5, 6):
            x = hx + j * 13 * s
            rr(d, [x - 6 * s, hy - 20 * s, x + 6 * s, hy + 120 * s], 6 * s, c(p["hc"]))
    # body
    rr(d, [cx - 115 * s, base - 345 * s, cx + 115 * s, base], 70 * s, out)
    # inner shirt / apron
    if p["hair"] == "afro":   # blazer with white shirt V
        d.polygon([(cx - 35 * s, base - 345 * s), (cx + 35 * s, base - 345 * s), (cx, base - 230 * s)], fill=c(WHITE))
        d.line([(cx - 35 * s, base - 345 * s), (cx - 5 * s, base - 200 * s)], fill=c((15, 25, 50)), width=max(2, int(5 * s)))
        d.line([(cx + 35 * s, base - 345 * s), (cx + 5 * s, base - 200 * s)], fill=c((15, 25, 50)), width=max(2, int(5 * s)))
    if p["hair"] == "wrap":   # apron over white tee
        rr(d, [cx - 115 * s, base - 345 * s, cx + 115 * s, base], 70 * s, c(WHITE))
        rr(d, [cx - 75 * s, base - 300 * s, cx + 75 * s, base], 25 * s, out)
        d.line([(cx - 75 * s, base - 290 * s), (cx - 45 * s, base - 350 * s)], fill=out, width=max(2, int(8 * s)))
        d.line([(cx + 75 * s, base - 290 * s), (cx + 45 * s, base - 350 * s)], fill=out, width=max(2, int(8 * s)))
    if p["hair"] == "bun":    # polo collar
        d.polygon([(cx - 40 * s, base - 345 * s), (cx, base - 300 * s), (cx - 10 * s, base - 345 * s)], fill=c(WHITE))
        d.polygon([(cx + 40 * s, base - 345 * s), (cx, base - 300 * s), (cx + 10 * s, base - 345 * s)], fill=c(WHITE))
    # badge
    if name != "Sarah":
        bx, by = cx + 30 * s, base - 270 * s
        rr(d, [bx, by, bx + 70 * s, by + 26 * s], 5 * s, c(WHITE), outline=c(CORAL), width=max(1, int(2 * s)))
        if s > 0.45: ctext(d, (bx + 35 * s, by + 13 * s), "LINCE", F(max(8, int(14 * s))), c(CORAL))
    # neck & head
    rr(d, [hx - 24 * s, hy + 50 * s, hx + 24 * s, hy + 92 * s], 10 * s, skin)
    d.ellipse([hx - hr * .92, hy - hr, hx + hr * .92, hy + hr * 1.05], fill=skin)
    # ears
    d.ellipse([hx - hr * 1.02, hy - 8 * s, hx - hr * .78, hy + 24 * s], fill=skin)
    d.ellipse([hx + hr * .78, hy - 8 * s, hx + hr * 1.02, hy + 24 * s], fill=skin)
    hc = c(p["hc"])
    if p["hair"] == "afro":
        d.ellipse([hx - hr * 1.1, hy - hr * 1.35, hx + hr * 1.1, hy - hr * 0.05], fill=hc)
    elif p["hair"] == "bun":
        d.ellipse([hx - 28 * s, hy - hr * 1.65, hx + 28 * s, hy - hr * 0.95], fill=hc)
        d.chord([hx - hr * .98, hy - hr * 1.12, hx + hr * .98, hy + hr * .5], 180, 360, fill=hc)
    elif p["hair"] == "wrap":
        d.chord([hx - hr * 1.05, hy - hr * 1.5, hx + hr * 1.05, hy + hr * .45], 180, 360, fill=hc)
        d.ellipse([hx + hr * .3, hy - hr * 1.55, hx + hr * 1.0, hy - hr * .85], fill=hc)
        for j in range(5):
            x = hx - hr * .8 + j * hr * .4
            d.ellipse([x - 5 * s, hy - hr * .75 - 5 * s, x + 5 * s, hy - hr * .75 + 5 * s], fill=c(GOLD))
    elif p["hair"] == "braids":
        d.chord([hx - hr * 1.0, hy - hr * 1.15, hx + hr * 1.0, hy + hr * .45], 180, 360, fill=hc)
    # eyes (blink)
    blink = (t * 1.0 + cx * 0.01) % 3.3 < 0.12
    for ex in (-1, 1):
        ex_ = hx + ex * 26 * s; ey = hy + 4 * s
        if blink:
            d.line([(ex_ - 10 * s, ey), (ex_ + 10 * s, ey)], fill=c(BLACK), width=max(1, int(3 * s)))
        else:
            d.ellipse([ex_ - 11 * s, ey - 9 * s, ex_ + 11 * s, ey + 9 * s], fill=c(WHITE))
            d.ellipse([ex_ - 6 * s, ey - 6 * s, ex_ + 6 * s, ey + 6 * s], fill=c(BLACK))
        d.arc([ex_ - 14 * s, ey - 24 * s, ex_ + 14 * s, ey - 8 * s], 200, 340, fill=c(BLACK), width=max(1, int(3 * s)))
    # mouth
    my = hy + 40 * s
    if mouth > 0.06:
        mh = (5 + 20 * mouth) * s
        d.ellipse([hx - 17 * s, my - mh / 2, hx + 17 * s, my + mh / 2], fill=c((90, 20, 30)))
    else:
        d.arc([hx - 20 * s, my - 16 * s, hx + 20 * s, my + 8 * s], 20, 160, fill=c((90, 20, 30)), width=max(2, int(4 * s)))
    # arms + optional box
    if hold_box:
        rr(d, [cx - 70 * s, base - 240 * s, cx + 70 * s, base - 140 * s], 8 * s, (210, 170, 120), outline=(150, 110, 70), width=2)
        ctext(d, (cx, base - 205 * s), "LINCE", F(max(9, int(22 * s))), CORAL)
        ctext(d, (cx, base - 168 * s), "SIZE M", F(max(8, int(16 * s))), NAVY)
        for ex in (-1, 1):
            d.ellipse([cx + ex * 70 * s - 16 * s, base - 205 * s, cx + ex * 70 * s + 16 * s, base - 173 * s], fill=skin)
    if label:
        f = F(max(14, int(24 * s)))
        nm = name; tw = d.textlength(nm, font=f)
        ly = base + 14
        rr(d, [cx - tw / 2 - 16, ly, cx + tw / 2 + 16, ly + 34 * max(s, .7)], 14, NAVY if not dim else (150, 155, 170))
        ctext(d, (cx, ly + 17 * max(s, .7)), nm, f, WHITE)
        f2 = F(max(12, int(17 * s)), False)
        ctext(d, (cx, ly + 34 * max(s, .7) + 16), ROLES[name], f2, (60, 60, 60) if not dim else (150, 150, 150))

# ---------- backgrounds ----------
TOP, BOT = 110, 960
def shop_bg():
    im = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(im)
    d.rectangle([0, TOP, W, BOT], fill=(247, 236, 222))
    d.rectangle([0, 800, W, BOT], fill=(214, 190, 160))
    for y in (300, 420, 540):
        d.rectangle([20, y, W - 20, y + 10], fill=(150, 110, 75))
        cols = [CORAL, NAVY, (31, 162, 166), GOLD, WHITE, (120, 70, 140)]
        for j in range(15):
            x = 34 + j * 45
            rr(d, [x, y - 70, x + 36, y], 4, cols[(j + y // 120) % len(cols)], outline=(200, 190, 180))
    rr(d, [200, 140, 520, 230], 16, NAVY)
    ctext(d, (360, 175), "LINCE", F(52), CORAL)
    ctext(d, (360, 213), "UNDERGARMENTS", F(18), WHITE)
    # counter
    rr(d, [380, 720, 700, 830], 10, (120, 80, 50))
    flag(d, 640, 668, 50, 34); d.line([(640, 668), (640, 722)], fill=BLACK, width=3)
    return im

def stock_bg():
    im = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(im)
    d.rectangle([0, TOP, W, BOT], fill=(225, 228, 232))
    d.rectangle([0, 820, W, BOT], fill=(170, 170, 175))
    sizes = ["S", "M", "L", "XL"]
    for r, y in enumerate((260, 410, 560, 710)):
        d.rectangle([20, y, W - 20, y + 10], fill=(110, 110, 120))
        for j in range(8):
            x = 32 + j * 84
            rr(d, [x, y - 100, x + 74, y], 6, (210, 170, 120), outline=(150, 110, 70), width=2)
            ctext(d, (x + 37, y - 60), "LINCE", F(13), CORAL)
            ctext(d, (x + 37, y - 32), sizes[r], F(22), NAVY)
    rr(d, [190, 125, 530, 180], 12, NAVY); ctext(d, (360, 152), "LINCE STOCKROOM", F(26), GOLD)
    return im

def plain_bg(c=(243, 238, 248)):
    im = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(im)
    d.rectangle([0, TOP, W, BOT], fill=c)
    for i in range(12):
        d.ellipse([-80 + i * 90, 880, 40 + i * 90, 1000], fill=tuple(max(0, v - 10) for v in c))
    return im

BG = {"shop": shop_bg(), "stock": stock_bg(), "plain": plain_bg(), "plain2": plain_bg((232, 244, 240))}

def header(d):
    d.rectangle([0, 0, W, TOP], fill=NAVY)
    d.text((26, 55), "LINCE", font=F(54), fill=CORAL, anchor="lm")
    d.text((212, 40), "UNDERGARMENTS", font=F(22), fill=WHITE, anchor="lm")
    d.text((212, 72), "Kampala, Uganda", font=F(20, False), fill=GOLD, anchor="lm")
    flag(d, 620, 33, 72, 46)

def caption(d, s, t):
    d.rectangle([0, BOT, W, H], fill=(18, 24, 40))
    d.rectangle([0, BOT, W, BOT + 6], fill=CORAL)
    sp = s["sp"]
    f = F(28); nm = f"{sp} · {ROLES[sp]}"
    d.text((34, BOT + 46), nm, font=f, fill=NAMECOL[sp], anchor="lm")
    if s.get("lg"):
        chip(d, W - 240, BOT + 26, "LUGANDA", GOLD, NAVY, size=18)
        y0 = BOT + 98
        for i, ln in enumerate(wrap(s["tx"], F(34), W - 68, d)[:3]):
            d.text((34, y0 + i * 46), ln, font=F(34), fill=GOLD, anchor="lm"); last = y0 + i * 46
        for i, ln in enumerate(wrap("English: " + s["en"], F(26, False), W - 68, d)[:3]):
            d.text((34, last + 56 + i * 36), ln, font=F(26, False), fill=(200, 205, 220), anchor="lm")
        return
    lines = wrap(s["tx"], F(31, False), W - 68, d)
    # page captions to max 5 lines, by progress
    pages = [lines[i:i + 5] for i in range(0, len(lines), 5)]
    prog = (t - s["t0"]) / max(0.1, s["speech_end"] - s["t0"])
    pg = pages[min(len(pages) - 1, int(prog * len(pages)))]
    for i, ln in enumerate(pg):
        d.text((34, BOT + 98 + i * 42), ln, font=F(31, False), fill=WHITE, anchor="lm")

def chip(d, x, y, text, fill=CORAL, fc=WHITE, size=24):
    f = F(size); tw = d.textlength(text, font=f)
    rr(d, [x, y, x + tw + 36, y + size + 22], (size + 22) // 2, fill)
    d.text((x + 18, y + (size + 22) / 2), text, font=f, fill=fc, anchor="lm")

def product_pack(d, cx, cy, s=1.0):
    rr(d, [cx - 150 * s, cy - 110 * s, cx + 150 * s, cy + 110 * s], 18 * s, NAVY)
    rr(d, [cx - 135 * s, cy - 95 * s, cx + 135 * s, cy + 95 * s], 12 * s, (36, 56, 96))
    ctext(d, (cx, cy - 45 * s), "LINCE", F(int(56 * s)), CORAL)
    ctext(d, (cx, cy + 5 * s), "EVERYDAY COTTON", F(int(20 * s)), WHITE)
    ctext(d, (cx, cy + 32 * s), "3-PACK", F(int(20 * s)), GOLD)
    for j, col in enumerate([CORAL, WHITE, GOLD]):
        x = cx - 70 * s + j * 70 * s
        d.polygon([(x - 26 * s, cy + 55 * s), (x + 26 * s, cy + 55 * s), (x + 20 * s, cy + 85 * s), (x + 4 * s, cy + 85 * s), (x, cy + 75 * s), (x - 4 * s, cy + 85 * s), (x - 20 * s, cy + 85 * s)], fill=col)

def phone(d, cx, cy, s, title, body_fn):
    rr(d, [cx - 80 * s, cy - 150 * s, cx + 80 * s, cy + 150 * s], 22 * s, BLACK)
    rr(d, [cx - 70 * s, cy - 136 * s, cx + 70 * s, cy + 136 * s], 14 * s, WHITE)
    ctext(d, (cx, cy - 118 * s), title, F(int(15 * s)), (40, 140, 80) if "Status" in title else (60, 90, 200))
    body_fn(cx, cy)

# ---------- scene renderers ----------
def speaking(name, s, t): return amp(t) if s["sp"] == name and t < s["speech_end"] else 0.0

def render(t):
    s = seg_at(t); sc = s["sc"]; lt = t - s["t0"]; prog = lt / max(.1, s["speech_end"] - s["t0"])
    if sc in ("title", "team", "floor", "story1", "story2", "story4", "story5", "end"): im = BG["shop"].copy()
    elif sc in ("stock", "story3"): im = BG["stock"].copy()
    elif sc == "channels": im = BG["plain2"].copy()
    else: im = BG["plain"].copy()
    d = ImageDraw.Draw(im)
    m = lambda n: speaking(n, s, t)

    if sc == "title":
        person(d, "Maya", 360, 800, 0.85, t, m("Maya"))
        a = ease(lt / 0.8)
        rr(d, [60, 245 - 30 * (1 - a), 660, 365 - 30 * (1 - a)], 26, (255, 255, 255))
        ctext(d, (360, 283 - 30 * (1 - a)), "Comfort you can feel", F(38), NAVY)
        ctext(d, (360, 333 - 30 * (1 - a)), "every day 🇺🇬".replace("🇺🇬", ""), F(34), CORAL)
    elif sc == "team":
        rr(d, [80, 250, 640, 320], 20, WHITE); ctext(d, (360, 285), "MEET THE LINCE TEAM", F(36), NAVY)
        for i, (n, x) in enumerate((("Faith", 130), ("Maya", 360), ("Favour", 590))):
            a = ease((lt - i * 0.35) / 0.6)
            person(d, n, x, 790 + (1 - a) * 300, 0.72, t, m(n), dim=(n != "Maya"))
    elif sc == "floor":
        person(d, "Favour", 300, 790, 0.95, t, m("Favour"))
        chip(d, 40, 600, "Sales Assistant", CORAL); chip(d, 450, 300 + 0, "Right fit", NAVY, size=22)
        chip(d, 470, 365, "Happy team", GOLD, NAVY, size=22)
    elif sc == "stock":
        person(d, "Faith", 360, 800, 0.95, t, m("Faith"))
        chip(d, 60, 196, "Counted", NAVY, size=22)
        chip(d, 230, 196, "Clean", NAVY, size=22); chip(d, 370, 196, "Ready in stock", CORAL, size=22)
    elif sc == "steps":
        ctext(d, (360, 165), "HOW TO ADVERTISE A PRODUCT", F(32), NAVY)
        steps = [("1", "Know your product", "What makes it special?"),
                 ("2", "Know your customer", "Who buys it, where are they?"),
                 ("3", "One clear message", "Share it everywhere they look")]
        times = [0.18, 0.42, 0.66]
        for i, (nmb, a1, a2) in enumerate(steps):
            a = ease((prog - times[i]) / 0.08)
            if a <= 0: continue
            y = 215 + i * 150; x = 40 + (1 - a) * 400
            rr(d, [x, y, x + 640, y + 130], 22, WHITE, outline=(220, 210, 230), width=2)
            d.ellipse([x + 22, y + 25, x + 102, y + 105], fill=CORAL)
            ctext(d, (x + 62, y + 65), nmb, F(42), WHITE)
            d.text((x + 125, y + 45), a1, font=F(32), fill=NAVY, anchor="lm")
            d.text((x + 125, y + 90), a2, font=F(23, False), fill=(80, 80, 90), anchor="lm")
        person(d, "Maya", 360, 920, 0.5, t, m("Maya"), label=False)
    elif sc == "product":
        chip(d, 40, 135, "CLEAR EXAMPLE", GOLD, NAVY)
        a = ease(lt / 0.7)
        product_pack(d, 360, 330, 0.6 + 0.4 * a)
        tags = [("Product:", "LINCE everyday cotton pack", 0.25), ("Message:", "Soft · Comfortable · Every day", 0.6)]
        for i, (k, v, tm) in enumerate(tags):
            b = ease((prog - tm) / 0.1)
            if b <= 0: continue
            y = 500 + i * 100
            rr(d, [40, y, 680, y + 84], 18, WHITE, outline=CORAL, width=3)
            d.text((62, y + 42), k, font=F(26), fill=CORAL, anchor="lm")
            d.text((210, y + 42), v, font=F(25), fill=NAVY, anchor="lm")
        person(d, "Favour", 600, 940, 0.42, t, m("Favour"), label=False)
    elif sc == "channels":
        ctext(d, (360, 160), "WHERE WE ADVERTISE", F(34), NAVY)
        def ad_body(cx, cy, s=0.85):
            product_pack(d, cx, cy - 20, 0.38)
            ctext(d, (cx, cy + 60), "Buy 3, get 1", F(15), NAVY); ctext(d, (cx, cy + 82), "FREE!", F(18), CORAL)
        items = [(130, "WhatsApp Status", 0.12), (360, "Social media", 0.35), (590, "Shop poster", 0.5)]
        for cx, title, tm in items:
            a = ease((prog - tm) / 0.1)
            if a <= 0: continue
            cy = 400 + (1 - a) * 80
            if title == "Shop poster":
                rr(d, [cx - 95, cy - 150, cx + 95, cy + 150], 8, WHITE, outline=NAVY, width=5)
                ctext(d, (cx, cy - 125), "POSTER", F(16), NAVY)
                ad_body(cx, cy)
            else:
                phone(d, cx, cy, 1.0, title, lambda X, Y: ad_body(X, Y))
            ctext(d, (cx, 585), title, F(20), NAVY)
        b = ease((prog - 0.72) / 0.1)
        if b > 0:
            rr(d, [110, 640, 610, 740], 50, CORAL)
            ctext(d, (360, 678), "BUY 3, GET 1 FREE", F(36), WHITE)
            ctext(d, (360, 718), "(example offer)", F(18, False), WHITE)
        person(d, "Maya", 360, 950, 0.38, t, m("Maya"), label=False)
    elif sc.startswith("story"):
        steps = {"story1": "1. Sarah sees the advert", "story2": "2. Favour finds her fit",
                 "story3": "3. Faith brings the stock", "story4": "4. Maya serves at the counter",
                 "story5": "5. Happy customer tells a friend"}
        chip(d, 24, 244, "EXAMPLE", GOLD, NAVY, size=22)
        chip(d, 175, 244, steps[sc], NAVY, size=22)
        if sc == "story1":
            a = ease(lt / 1.0)
            person(d, "Favour", 220, 800, 0.78, t, 0, dim=True)
            person(d, "Sarah", 520 + (1 - a) * 300, 800, 0.78, t, m("Sarah"))
            # phone in hand showing ad
            phone(d, 640 + (1 - a) * 300, 560, 0.5, "Status", lambda X, Y: product_pack(d, X, Y, 0.18))
        elif sc == "story2":
            person(d, "Favour", 220, 800, 0.78, t, m("Favour"))
            person(d, "Sarah", 520, 800, 0.78, t, 0, dim=True)
            chip(d, 300, 330, "Size: M ✓".replace("✓", ""), CORAL, size=30)
        elif sc == "story3":
            a = ease(lt / 0.8)
            person(d, "Faith", 200 + (1 - a) * -250, 810, 0.78, t, m("Faith"), hold_box=True)
            person(d, "Sarah", 530, 810, 0.78, t, 0, dim=True)
        elif sc == "story4":
            person(d, "Maya", 540, 790, 0.78, t, m("Maya"))
            person(d, "Sarah", 200, 800, 0.78, t, 0, dim=True)
            rr(d, [300, 560, 400, 680], 10, CORAL); ctext(d, (350, 610), "LINCE", F(18), WHITE)
            d.arc([320, 530, 380, 590], 180, 360, fill=CORAL, width=6)
        elif sc == "story5":
            person(d, "Sarah", 360, 800, 0.9, t, m("Sarah"))
            for k in range(5):
                ctext(d, (180 + k * 90, 300), "★", F(54), GOLD)
    elif sc == "end":
        a = ease(lt / 0.8)
        for n, x in (("Faith", 130), ("Maya", 360), ("Favour", 590)):
            person(d, n, x, 800, 0.72, t, m(n))
        rr(d, [50, 260 - 40 * (1 - a), 670, 400 - 40 * (1 - a)], 26, NAVY)
        ctext(d, (360, 305 - 40 * (1 - a)), "Visit LINCE, Kampala", F(40), GOLD)
        ctext(d, (360, 360 - 40 * (1 - a)), "Comfort starts here!", F(34), WHITE)

    header(d)
    caption(d, s, t)
    # fade in/out
    if t < 0.5 or t > total - 1.0:
        k = min(t / 0.5, (total - t) / 1.0); k = max(0, min(1, k))
        im = Image.blend(Image.new("RGB", (W, H), BLACK), im, k)
    return im

if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:  # preview stills
        for tt in map(float, sys.argv[1:]):
            render(tt).save(os.path.join(D, f"prev_{tt:05.1f}.png"))
        print(json.dumps([(s["sc"], round(s["t0"], 1), round(s["t1"], 1)) for s in segs])); sys.exit()
    nf = int(total * FPS)
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                          "-r", str(FPS), "-i", "-", "-i", AUDIO, "-c:v", "libx264", "-preset", "medium", "-crf", "21",
                          "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", OUT],
                         stdin=subprocess.PIPE)
    for i in range(nf):
        p.stdin.write(render(i / FPS).tobytes())
    p.stdin.close(); p.wait()
    print("done", OUT, round(total, 1), "s")
