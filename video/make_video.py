#!/usr/bin/env python3
"""Build 'Claude Haiku vs Sonnet' explainer video with free tools (PIL + Kokoro neural TTS + ffmpeg).

Usage: pip install kokoro-onnx soundfile pillow
       KOKORO_DIR=/path/to/models python3 make_video.py OUTPUT_DIR
"""
import os, subprocess, wave, sys
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = sys.argv[1]
WORK = os.path.join(OUT_DIR, "work")
os.makedirs(WORK, exist_ok=True)
W, H, FPS = 1280, 720, 30
BLUE, AMBER = (56, 189, 248), (245, 158, 11)
WHITE, GREY, CARD = (241, 245, 249), (148, 163, 184), (30, 41, 59)
FD = "/usr/share/fonts/truetype/dejavu/"

def font(size, bold=False, mono=False):
    name = "DejaVuSansMono" + ("-Bold" if bold else "") if mono else "DejaVuSans" + ("-Bold" if bold else "")
    return ImageFont.truetype(FD + name + ".ttf", size)

def wrap(text, f, maxw):
    out = []
    for para in text.split("\n"):
        lead = para[:len(para) - len(para.lstrip(" "))]
        words, line = para.lstrip(" ").split(" "), lead
        for w in words:
            t = (line + " " + w) if line.strip() else line + w
            if f.getlength(t) <= maxw or not line:
                line = t
            else:
                out.append(line); line = w
        out.append(line)
    return out

def text_el(text, size, color=WHITE, maxw=1100, bold=False, mono=False, align="left"):
    f = font(size, bold, mono)
    lines = wrap(text, f, maxw) if not mono else text.split("\n")
    lh = int(size * 1.35)
    w = int(max(f.getlength(l) for l in lines)) + 4
    img = Image.new("RGBA", (w, lh * len(lines) + 6), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        x = (w - f.getlength(l)) / 2 if align == "center" else 0
        d.text((x, i * lh), l, font=f, fill=color)
    return img

def card(label, body, accent, w, mono=False, size=24):
    pad = 24
    lab = text_el(label, 17, accent, bold=True)
    bod = text_el(body, size, WHITE, maxw=w - 2 * pad - 8, mono=mono)
    h = pad + lab.height + 10 + bod.height + pad
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, w - 1, h - 1), 18, fill=CARD + (245,), outline=accent + (120,), width=2)
    d.rounded_rectangle((0, 0, 8, h - 1), 4, fill=accent)
    img.alpha_composite(lab, (pad + 8, pad))
    img.alpha_composite(bod, (pad + 8, pad + lab.height + 10))
    return img

def pill(text, color):
    f = font(18, True)
    w = int(f.getlength(text)) + 32
    img = Image.new("RGBA", (w, 36), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, w - 1, 35), 18, fill=color)
    d.text((16, 7), text, font=f, fill=(15, 23, 42))
    return img

def bar(width, color, h=34):
    img = Image.new("RGBA", (max(width, 10), h), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle((0, 0, max(width, 10) - 1, h - 1), 8, fill=color)
    return img

def title_el():
    parts = [text_el("Claude Haiku", 62, BLUE, bold=True), text_el("vs", 44, GREY, bold=True), text_el("Claude Sonnet", 62, AMBER, bold=True)]
    gap = 36
    w = sum(p.width for p in parts) + 2 * gap
    img = Image.new("RGBA", (w, parts[0].height), (0, 0, 0, 0))
    x = 0
    for p in parts:
        img.alpha_composite(p, (x, (img.height - p.height) // 2 + (8 if p is parts[1] else 0))); x += p.width + gap
    return img

def header(tag, color, title):
    return [(pill(tag, color), 80, 40, 0), (text_el(title, 40, WHITE, bold=True), 80, 88, 0)]

def example(tag, color, title, s, prompt, reply, reply_mono=False, prompt_label="YOUR PROMPT", reply_label=None, reply_size=24):
    model = "HAIKU" if color == BLUE else "SONNET"
    els = header(tag, color, title)
    els.append((card(prompt_label, prompt, GREY, 520, size=23), 80, 175, 1))
    els.append((text_el("→", 54, color, bold=True), 612, 240, 2))
    els.append((card(reply_label or f"{model} REPLIES", reply, color, 540, mono=reply_mono, size=reply_size), 670, 175, 2))
    return {"s": s, "els": els}

# ---------------------------------------------------------------- scenes
scenes = []

scenes.append({"s": ["Claude Haiku versus Claude Sonnet.",
                     "Which one should you actually use?",
                     "Here is a simple guide, with real examples."],
               "els": [(title_el(), None, 200, 0),
                       (text_el("Which one should you use?", 40, WHITE, maxw=1000, align="center"), None, 330, 1),
                       (text_el("A simple guide with real examples", 28, GREY, align="center"), None, 400, 2)]})

scenes.append({"s": ["Claude Haiku is the sprinter.",
                     "It is the fastest, lowest cost model, built for simple tasks at high volume.",
                     "Claude Sonnet is the thinker.",
                     "It reasons more deeply, so it handles harder, multi step work."],
               "els": header("THE BASICS", GREY, "Meet the two models") + [
                   (card("CLAUDE HAIKU  ·  THE SPRINTER", "• Fastest replies\n• Lowest cost\n• Simple tasks at high volume", BLUE, 530, size=28), 80, 180, 0),
                   (card("CLAUDE SONNET  ·  THE THINKER", "• Deeper reasoning\n• Harder, multi-step work\n• Higher-quality writing & code", AMBER, 530, size=28), 670, 180, 2)]})

scenes.append(example("HAIKU · EXAMPLE 1", BLUE, "Sort support tickets",
    ["Haiku example one: sorting support tickets.",
     "Ask it to label each ticket by topic and urgency.",
     "It answers in a fraction of a second, so it can sort thousands a day."],
    'Label this ticket by topic and urgency:\n"I was charged twice this month!"',
    "Topic: Billing\nUrgency: High", reply_size=30))

scenes.append(example("HAIKU · EXAMPLE 2", BLUE, "Summarize long chats and emails",
    ["Example two: summarizing.",
     "Paste a long chat or email thread, and ask for three bullet points.",
     "Haiku gives you the key facts in seconds."],
    "Summarize this 40-message team chat in 3 bullet points.",
    "• Launch moved to Friday\n• Maya owns the design fix\n• Budget approved"))

scenes.append(example("HAIKU · EXAMPLE 3", BLUE, "Pull data out of text",
    ["Example three: pulling data out of text.",
     "Give it an invoice or a form, and ask for clean, structured fields.",
     "Perfect for filling spreadsheets automatically."],
    'Extract name, date and total as JSON:\n"Invoice from Acme Co, 3 March, total $240"',
    '{\n  "name":  "Acme Co",\n  "date":  "3 March",\n  "total": 240\n}', reply_mono=True))

scenes.append(example("HAIKU · EXAMPLE 4", BLUE, "Power a live chatbot",
    ["Example four: live chatbots.",
     "On a website help widget, customers expect instant replies.",
     "Haiku's speed keeps the conversation feeling natural."],
    "What are your opening hours?",
    "We're open 9am to 6pm, Monday to Saturday. Anything else I can help with?",
    prompt_label="CUSTOMER", reply_label="HAIKU BOT"))

scenes.append(example("SONNET · EXAMPLE 1", AMBER, "Write and fix code",
    ["Now Sonnet. Example one: writing and fixing code.",
     "Paste a function that crashes, and ask Sonnet to find the bug.",
     "It explains the cause, and gives you a working fix."],
    "This crashes on an empty list. Find and fix the bug:\n\ndef average(nums):\n  return sum(nums) / len(nums)",
    "# Cause: divide by zero\n# when the list is empty\ndef average(nums):\n    if not nums:\n        return 0\n    return sum(nums) / len(nums)",
    reply_mono=True, reply_size=21))

scenes.append(example("SONNET · EXAMPLE 2", AMBER, "Analyze long documents",
    ["Example two: long documents.",
     "Give Sonnet a fifty page report, and ask what matters for your decision.",
     "It weighs the details, and writes a clear recommendation."],
    "Read this 50-page market report. What are the 3 biggest risks for our launch, and what should we do?",
    "1. Competitor price cuts → lock in early deals\n2. Supply delays → order stock 6 weeks sooner\n3. New regulation → book a legal review now",
    reply_size=22))

scenes.append(example("SONNET · EXAMPLE 3", AMBER, "Run multi-step agents",
    ["Example three: multi step agents.",
     "Ask Sonnet to plan and carry out a whole task, using tools along the way.",
     "It keeps track of every step until the job is done."],
    "Research 5 competitors, compare their prices, and draft a summary email to my team.",
    "✓ Searched for competitors\n✓ Collected pricing pages\n✓ Built a comparison table\n✓ Drafted the email",
    reply_label="SONNET WORKS STEP BY STEP"))

cost = header("COST", GREY, "Price per million tokens (Claude API)")
for i, (name, col, inp, outp, ow, sidx) in enumerate([("Haiku", BLUE, "$0.10", "$0.50", 28, 1), ("Sonnet", AMBER, "$2", "$10", 560, 2)]):
    y = 200 + i * 150
    cost += [(text_el(name, 34, col, bold=True), 80, y, sidx),
             (text_el(f"input {inp}  ·  output {outp}", 24, GREY), 260, y + 4, sidx),
             (bar(ow, col), 260, y + 50, sidx)]
cost += [(text_el("≈ 20× more", 34, AMBER, bold=True), 860, 400, 2),
         (text_el("Haiku price shown is for prompts up to 100K tokens.", 18, GREY), 80, 520, 3)]
scenes.append({"s": ["What about cost?",
                     "Haiku costs ten cents per million input tokens.",
                     "Sonnet costs two dollars, about twenty times more.",
                     "So use Sonnet where the extra thinking is worth it."], "els": cost})

scenes.append({"s": ["How do you switch models?",
                     "In the Claude app, open the model menu and pick the one you want.",
                     "In the API, just change the model name in your request."],
               "els": header("HOW TO USE THEM", GREY, "Switching between models") + [
                   (card("IN THE CLAUDE APP", "Open the model menu\n→ choose the model you want", GREY, 400, size=26), 80, 180, 1),
                   (card("IN THE API (Python)",
                         'client.messages.create(\n  model="claude-haiku-5-5",\n  # model="claude-sonnet-5-5",\n  max_tokens=1024,\n  messages=[{"role": "user",\n             "content": "..."}],\n)',
                         AMBER, 650, mono=True, size=21), 540, 180, 2)]})

scenes.append({"s": ["Here is the simple rule.",
                     "Start with Haiku for quick, simple, high volume jobs.",
                     "If answers feel shallow, or the task needs real reasoning, switch to Sonnet.",
                     "Many apps use both. Haiku handles the easy requests, and hands the hard ones to Sonnet."],
               "els": header("THE RULE", GREY, "Which one should you pick?") + [
                   (card("STEP 1", "Start with Haiku for quick, simple, high-volume jobs", BLUE, 540, size=24), 80, 170, 1),
                   (card("STEP 2", "Answers too shallow or task needs reasoning? Switch to Sonnet", AMBER, 540, size=24), 80, 350, 2),
                   (card("PRO TIP · USE BOTH", "Requests → Haiku\n  easy → answered instantly\n  hard → handed to Sonnet", GREY, 520, size=24), 680, 220, 3)]})

scenes.append({"s": ["Haiku for speed and scale.",
                     "Sonnet for depth and quality.",
                     "Choose by speed, cost, and depth, and you will pick the right Claude every time."],
               "els": [(text_el("Haiku", 70, BLUE, bold=True), 200, 170, 0),
                       (text_el("speed & scale", 32, WHITE), 200, 265, 0),
                       (text_el("Sonnet", 70, AMBER, bold=True), 760, 170, 1),
                       (text_el("depth & quality", 32, WHITE), 760, 265, 1),
                       (text_el("Choose by speed, cost and depth.", 38, WHITE, bold=True, align="center"), 300, 400, 2)]})

# ---------------------------------------------------------------- pictures of the two models
def badge(kind, size):
    """Original icon art: Haiku = lightning bolt (speed), Sonnet = light bulb (thinking). Drawn 4x then downsampled."""
    S = 4 * size; u = S / 100
    col = BLUE if kind == "haiku" else AMBER
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((2 * u, 2 * u, 98 * u, 98 * u), fill=col + (40,))                       # glow
    d.ellipse((8 * u, 8 * u, 92 * u, 92 * u), fill=CARD + (255,), outline=col, width=int(4 * u))
    P = lambda pts: [(x * u, y * u) for x, y in pts]
    if kind == "haiku":
        for y, x0 in ((38, 20), (50, 14), (62, 20)):                                 # speed lines
            d.line(P([(x0, y), (x0 + 16, y)]), fill=col + (170,), width=int(4 * u))
        d.polygon(P([(60, 18), (36, 54), (52, 54), (44, 84), (72, 44), (56, 44), (66, 18)]), fill=col)
    else:
        d.ellipse(P([(32, 22), (68, 58)]), fill=col)                                  # bulb
        d.polygon(P([(39, 52), (61, 52), (57, 64), (43, 64)]), fill=col)              # neck
        d.rounded_rectangle(P([(42, 66), (58, 71)]), int(2 * u), fill=WHITE)          # base
        d.rounded_rectangle(P([(44, 73), (56, 78)]), int(2 * u), fill=WHITE)
        d.arc(P([(40, 30), (54, 44)]), 180, 270, fill=WHITE, width=int(3 * u))        # shine
        for (x1, y1, x2, y2) in ((50, 10, 50, 16), (24, 22, 28, 26), (76, 22, 72, 26), (18, 40, 24, 40), (82, 40, 76, 40)):
            d.line(P([(x1, y1), (x2, y2)]), fill=col, width=int(3 * u))               # rays
    return img.resize((size, size), Image.LANCZOS)

def labeled(kind, size):
    b = badge(kind, size)
    lab = text_el("HAIKU" if kind == "haiku" else "SONNET", max(14, size // 9), BLUE if kind == "haiku" else AMBER, bold=True, align="center")
    img = Image.new("RGBA", (max(b.width, lab.width), b.height + 6 + lab.height), (0, 0, 0, 0))
    img.alpha_composite(b, ((img.width - b.width) // 2, 0))
    img.alpha_composite(lab, ((img.width - lab.width) // 2, b.height + 6))
    return img

# title: a picture above each name
scenes[0]["els"] += [(badge("haiku", 120), W // 2 - 340, 55, 0), (badge("sonnet", 120), W // 2 + 210, 55, 0)]
# meet the models: big picture under each card
scenes[1]["els"] += [(badge("haiku", 170), 345 - 85, 400, 0), (badge("sonnet", 170), 935 - 85, 400, 2)]
# example scenes: the model's picture in the top-right corner
for i in range(2, 6):
    scenes[i]["els"].append((labeled("haiku", 96), 1110, 30, 0))
for i in range(6, 9):
    scenes[i]["els"].append((labeled("sonnet", 96), 1110, 30, 0))
# cost, how-to and rule: both pictures side by side in the corner
for i in (9, 10, 11):
    scenes[i]["els"] += [(labeled("haiku", 80), 1000, 30, 0), (labeled("sonnet", 80), 1110, 30, 0)]
# outro: picture next to each name
scenes[12]["els"] += [(badge("haiku", 100), 85, 170, 0), (badge("sonnet", 100), 645, 170, 1)]

# ---------------------------------------------------------------- audio
RATE = None
# Free neural voice (Kokoro, Apache-2.0). Model files: github.com/thewh1teagle/kokoro-onnx releases "model-files-v1.0".
# Set KOKORO_DIR to the folder holding kokoro-v1.0.onnx and voices-v1.0.bin.
import soundfile as sf
from kokoro_onnx import Kokoro
KDIR = os.environ.get("KOKORO_DIR", ".")
_kokoro = Kokoro(os.path.join(KDIR, "kokoro-v1.0.onnx"), os.path.join(KDIR, "voices-v1.0.bin"))
def tts(text, path):
    samples, sr = _kokoro.create(text, voice=os.environ.get("VOICE", "af_heart"), speed=1.0, lang="en-us")
    sf.write(path, samples, sr, subtype="PCM_16")

pcm = bytearray()
timeline = []  # per scene: (start, end, [(sent_start, sent_end, text)])
t = 0.0
n = 0
for sc in scenes:
    s_start, sents = t, []
    t += 0.5
    if RATE: pcm += b"\0" * SW * CH * int(0.5 * RATE)
    for txt in sc["s"]:
        p = os.path.join(WORK, f"s{n}.wav"); n += 1
        tts(txt, p)
        with wave.open(p) as wf:
            if RATE is None:
                RATE, SW, CH = wf.getframerate(), wf.getsampwidth(), wf.getnchannels()
                pcm += b"\0" * SW * CH * int(0.5 * RATE)
            data = wf.readframes(wf.getnframes())
            dur = wf.getnframes() / RATE
        sents.append((t, t + dur, txt))
        pcm += data; t += dur
        pcm += b"\0" * SW * CH * int(0.35 * RATE); t += 0.35
    pcm += b"\0" * SW * CH * int(0.9 * RATE); t += 0.9
    timeline.append((s_start, t, sents))
total = t
audio = os.path.join(WORK, "voice.wav")
with wave.open(audio, "wb") as wf:
    wf.setnchannels(CH); wf.setsampwidth(SW); wf.setframerate(RATE); wf.writeframes(bytes(pcm))
print(f"audio {total:.1f}s", flush=True)

# ---------------------------------------------------------------- video
bg = Image.new("RGBA", (W, H))
d = ImageDraw.Draw(bg)
for y in range(H):
    k = y / H
    d.line([(0, y), (W, y)], fill=(int(15 + 10 * k), int(23 + 8 * k), int(42 + 20 * k), 255))
ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
od.ellipse((980, -200, 1480, 300), fill=(56, 189, 248, 22))
od.ellipse((-200, 480, 300, 980), fill=(245, 158, 11, 20))
bg.alpha_composite(ov)
cap_font = font(26)

def caption_img(text):
    lines = wrap(text, cap_font, 1080)
    h = 22 + 36 * len(lines)
    img = Image.new("RGBA", (W, h), (0, 0, 0, 0))
    dd = ImageDraw.Draw(img)
    dd.rounded_rectangle((80, 0, W - 80, h), 14, fill=(2, 6, 23, 200))
    for i, l in enumerate(lines):
        dd.text(((W - cap_font.getlength(l)) / 2, 10 + i * 36), l, font=cap_font, fill=WHITE)
    return img

caps = {}
out = os.path.join(OUT_DIR, "claude-haiku-vs-sonnet.mp4")
ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                       "-r", str(FPS), "-i", "-", "-i", audio, "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                       "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", out],
                      stdin=subprocess.PIPE)
nframes = int(total * FPS)
si = 0
for fi in range(nframes):
    ft = fi / FPS
    while si < len(timeline) - 1 and ft >= timeline[si][1]:
        si += 1
    s0, s1, sents = timeline[si]
    sc = scenes[si]
    fr = bg.copy()
    for img, x, y, idx in sc["els"]:
        appear = sents[min(idx, len(sents) - 1)][0] - 0.25 if idx > 0 else s0 + 0.1
        a = (ft - appear) / 0.45
        if a <= 0: continue
        a = min(a, 1.0); e = 1 - (1 - a) ** 3
        im = img if a >= 1 else img.copy()
        if a < 1:
            al = im.getchannel("A").point(lambda v: int(v * e)); im.putalpha(al)
        fr.alpha_composite(im, ((W - im.width) // 2 if x is None else x, int(y + 24 * (1 - e))))
    cur = next((s for s in sents if s[0] - 0.1 <= ft < s[1] + 0.35), None)
    if cur:
        if cur[2] not in caps: caps[cur[2]] = caption_img(cur[2])
        c = caps[cur[2]]; fr.alpha_composite(c, (0, H - c.height - 24))
    # progress bar
    ImageDraw.Draw(fr).rectangle((0, H - 6, int(W * ft / total), H), fill=BLUE if si < 6 else AMBER)
    # scene fade
    fade = min(1.0, (ft - s0) / 0.3, (s1 - ft) / 0.3)
    rgb = fr.convert("RGB")
    if fade < 1:
        rgb = Image.blend(Image.new("RGB", (W, H)), rgb, max(fade, 0))
    ff.stdin.write(rgb.tobytes())
ff.stdin.close(); ff.wait()
print("done", out, ff.returncode)
