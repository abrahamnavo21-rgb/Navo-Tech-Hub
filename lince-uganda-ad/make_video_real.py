"""LINCE Uganda ad, real-looking version: AI photos (SDXL-Turbo, generated locally) + Piper voices."""
import os, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import make_video as mv
from make_video import (W, H, FPS, TOP, BOT, NAVY, CORAL, GOLD, WHITE, F, rr, ctext, chip, ease,
                        header, caption, product_pack, phone, seg_at, segs, total, amp, ROLES, NAMECOL, AUDIO)

D = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(D, "photos")
OUT = "/home/user/Navo-Tech-Hub/lince-uganda-ad/LINCE_Uganda_Team_Ad_Action.mp4"
AH = BOT - TOP  # 850

PICK = {"maya": "maya_23", "favour": "favU_11_b", "faith": "faithB_11", "shop": "shop_11", "product": "product_23",
        "phone": "phone_23", "story1": "story1_11", "story2": "favU_story2_11_b", "story3": "faithB_story3_11",
        "story4": "story4_11", "story5": "story5_11",
        "maya_meeting": "maya_meeting_11", "maya_poster": "maya_poster_11", "maya_tablet": "maya_tablet_23",
        "maya_till": "maya_till_23", "favor_fold": "favU_fold_11_b", "favor_measure": "favU_measure_23_b",
        "favor_tags": "favU_tags_11_b", "favor_train": "favU_show_11_b", "faith_carry": "faithB_arrive_23",
        "faith_count": "faithB_count_11", "faith_shelf": "faithB_shelf_11", "faith_label": "faithB_label_11",
        "buy_sarah_pay": "buy_sarah_pay_11", "buy_man": "buy_man_23", "buy_mother": "buy_mother_23",
        "buy_student": "buy_student_11", "buy_elder": "buy_elder_11", "buy_friends": "buy_friends_23",
        "buy_leave": "buy_leave_11"}

# action montages: (photo, on-screen action label)
SEQ = {
 "title": [("maya", None), ("maya_poster", "Maya puts up the new advert poster"), ("maya_tablet", "Maya, the CEO, reviews the day's sales")],
 "floor": [("favour", None), ("favor_fold", "Favour folds and arranges the display"), ("favor_measure", "Favour measures a customer's size"),
           ("favor_tags", "Favour checks the price tags"), ("favor_train", "Favour shows a shopper where to find her size")],
 "stock": [("faith", None), ("faith_carry", "Faith checks the new delivery"), ("faith_count", "Faith keeps the stock records"),
           ("faith_shelf", "Faith inspects the displays"), ("faith_label", "Faith makes sure every size is labelled")],
 "story4": [("story4", "Maya hands Sarah her LINCE bag"), ("buy_sarah_pay", "Sarah pays with mobile money"), ("maya_till", "Maya prints the receipt")],
 "buyers": [("buy_man", "A father chooses vests"), ("buy_mother", "A mother shops with her son"),
            ("buy_student", "A student picks his favourite"), ("buy_elder", "A grandmother picks soft cotton"),
            ("buy_friends", "Friends shop together"), ("buy_leave", "Happy buyers head home")],
}

def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * s + .5), int(im.height * s + .5)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))

SRC = {k: cover(Image.open(os.path.join(IMG, v + ".png")).convert("RGB"), int(W * 1.12), int(AH * 1.12)) for k, v in PICK.items()}
BLUR = {k: SRC[k].filter(ImageFilter.GaussianBlur(10)) for k in ("shop", "phone", "maya_meeting")}

def kb(img, p, zoom_in=True, pan=0):
    """Ken Burns: crop from the 1.12x source."""
    z = (1.0 + 0.10 * p) if zoom_in else (1.10 - 0.10 * p)
    cw, ch = int(img.width / 1.12 / z * 1.0), int(img.height / 1.12 / z)
    cw, ch = min(cw * 1, img.width), min(ch, img.height)
    cx = img.width / 2 + pan * (img.width - cw) / 2 * (p - .5)
    x, y = int(cx - cw / 2), int((img.height - ch) / 2)
    x = max(0, min(img.width - cw, x))
    return img.crop((x, y, x + cw, y + ch)).resize((W, AH), Image.BILINEAR)

def triptych(t, speaker=None, p=0):
    im = Image.new("RGB", (W, AH), (245, 240, 232)); d = ImageDraw.Draw(im)
    pw = (W - 16) // 3
    for i, n in enumerate(("Maya", "Faith", "Favour")):
        src = SRC[n.lower()]
        crop = cover(src.crop((int(src.width * .12), 0, int(src.width * .88), src.height)), pw, AH - 210)
        x = 4 + i * (pw + 4); y = 190
        if speaker and n != speaker:
            crop = Image.blend(crop, Image.new("RGB", crop.size, (245, 240, 232)), 0.35)
        im.paste(crop, (x, y))
        if n == speaker:
            d.rectangle([x, y, x + pw - 1, y + AH - 211], outline=CORAL, width=6)
        rr(d, [x + 12, AH - 92, x + pw - 12, AH - 22], 14, NAVY)
        ctext(d, (x + pw / 2, AH - 68), n, F(26), WHITE)
        ctext(d, (x + pw / 2, AH - 40), ROLES[n], F(16, False), GOLD)
    return im, d

def lower_third(d, name, y=BOT - 120):
    f = F(30); tw = max(d.textlength(name, font=f), d.textlength(ROLES[name], font=F(20, False)))
    rr(d, [24, y, 24 + tw + 48, y + 92], 18, (18, 24, 40))
    d.rectangle([24, y + 14, 32, y + 78], fill=NAMECOL[name])
    d.text((48, y + 30), name, font=f, fill=WHITE, anchor="lm")
    d.text((48, y + 66), ROLES[name], font=F(20, False), fill=NAMECOL[name], anchor="lm")

def wave(d, t, s):
    a = amp(t) if t < s["speech_end"] else 0
    for i in range(5):
        h = 6 + 26 * a * (0.5 + 0.5 * np.sin(t * 20 + i * 1.7))
        x = W - 70 + i * 10
        d.rounded_rectangle([x, BOT + 46 - h / 2, x + 5, BOT + 46 + h / 2], 2, fill=NAMECOL[s["sp"]])

def scene(s, t):
    sc = s["sc"]; i = segs.index(s); a, b = i, i
    while a > 0 and segs[a - 1]["sc"] == sc: a -= 1
    while b < len(segs) - 1 and segs[b + 1]["sc"] == sc: b += 1
    g0, g1 = segs[a]["t0"], segs[b]["t1"]
    lt = t - g0; p = min(1, lt / max(.1, g1 - g0))
    prog = lt / max(.1, s["speech_end"] - s["t0"])
    img = Image.new("RGB", (W, H), WHITE)
    if sc in ("team", "end"):
        area, d2 = triptych(t, "Maya" if sc == "team" else None)
        img.paste(area, (0, TOP)); d = ImageDraw.Draw(img)
        if sc == "team":
            rr(d, [80, TOP + 50, 640, TOP + 130], 20, NAVY); ctext(d, (360, TOP + 90), "MEET THE LINCE TEAM", F(36), WHITE)
        else:
            a = ease(lt / .8)
            rr(d, [40, TOP + 20 - 30 * (1 - a), 680, TOP + 170 - 30 * (1 - a)], 24, NAVY)
            ctext(d, (360, TOP + 68 - 30 * (1 - a)), "Visit LINCE, Kampala", F(42), GOLD)
            ctext(d, (360, TOP + 126 - 30 * (1 - a)), "Comfort starts here!", F(36), WHITE)
        return img
    base = {"title": "maya", "floor": "favour", "stock": "faith", "steps": "shop", "product": "product",
            "channels": "phone"}.get(sc, sc)
    act = None
    if sc in SEQ:
        seq = SEQ[sc]; n = len(seq); k = min(n - 1, int(p * n)); sub = p * n - k
        dur_sub = (g1 - g0) / n
        frame = kb(SRC[seq[k][0]], sub, zoom_in=(k % 2 == 0), pan=0.5)
        into = sub * dur_sub
        if k > 0 and into < 0.4:
            prevf = kb(SRC[seq[k - 1][0]], 1.0, zoom_in=((k - 1) % 2 == 0), pan=0.5)
            frame = Image.blend(prevf, frame, into / 0.4)
        img.paste(frame, (0, TOP)); act = seq[k][1]
    else:
        src = BLUR["maya_meeting"] if sc == "steps" else SRC[base]
        img.paste(kb(src, p, zoom_in=(len(sc) % 2 == 0), pan=0.4), (0, TOP))
    d = ImageDraw.Draw(img)
    if act:
        ay = TOP + (90 if sc.startswith("story") else 24)
        f = F(24); tw = d.textlength(act, font=f)
        rr(d, [24, ay, 24 + tw + 70, ay + 48], 24, (255, 255, 255))
        d.ellipse([38, ay + 15, 56, ay + 33], fill=CORAL)
        d.text((66, ay + 24), act, font=f, fill=NAVY, anchor="lm")
    if sc == "buyers":
        chip(d, 24, TOP + 84, "OUR BUYERS", GOLD, NAVY, size=22)
        lower_third(d, "Maya")
    if sc == "title":
        a = ease(lt / .8)
        yy = TOP + 560 + 30 * (1 - a)
        rr(d, [40, yy, 680, yy + 130], 24, (255, 255, 255))
        ctext(d, (360, yy + 45), "Comfort you can feel", F(42), NAVY)
        ctext(d, (360, yy + 97), "every day", F(36), CORAL)
        lower_third(d, "Maya")
    elif sc == "floor":
        lower_third(d, "Favour")
    elif sc == "stock":
        lower_third(d, "Faith")
    elif sc == "steps":
        rr(d, [40, TOP + 30, 680, TOP + 110], 20, NAVY)
        ctext(d, (360, TOP + 70), "HOW TO ADVERTISE A PRODUCT", F(30), WHITE)
        steps = [("1", "Know your product", "What makes it special?"),
                 ("2", "Know your customer", "Who buys it, where are they?"),
                 ("3", "One clear message", "Share it everywhere they look")]
        for i, (nmb, a1, a2) in enumerate(steps):
            a = ease((prog - [0.18, 0.42, 0.66][i]) / 0.08)
            if a <= 0: continue
            y = TOP + 150 + i * 170; x = 40 + (1 - a) * 400
            rr(d, [x, y, x + 640, y + 140], 22, WHITE)
            d.ellipse([x + 22, y + 30, x + 102, y + 110], fill=CORAL)
            ctext(d, (x + 62, y + 70), nmb, F(42), WHITE)
            d.text((x + 125, y + 50), a1, font=F(32), fill=NAVY, anchor="lm")
            d.text((x + 125, y + 95), a2, font=F(23, False), fill=(80, 80, 90), anchor="lm")
        lower_third(d, "Maya")
    elif sc == "product":
        chip(d, 30, TOP + 30, "CLEAR EXAMPLE", GOLD, NAVY)
        a = ease(lt / .7)
        product_pack(d, 360, TOP + 290, 0.7 + 0.3 * a)
        for i, (k, v, tm) in enumerate((("Product:", "LINCE everyday cotton pack", .25), ("Message:", "Soft · Comfortable · Every day", .6))):
            b = ease((prog - tm) / .1)
            if b <= 0: continue
            y = TOP + 470 + i * 100
            rr(d, [30, y, 690, y + 84], 18, WHITE, outline=CORAL, width=3)
            d.text((52, y + 42), k, font=F(26), fill=CORAL, anchor="lm")
            d.text((200, y + 42), v, font=F(25), fill=NAVY, anchor="lm")
        lower_third(d, "Favour")
    elif sc == "channels":
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        od.rectangle([0, TOP, W, BOT], fill=(10, 15, 30, 120)); img.paste(ov, (0, 0), ov); d = ImageDraw.Draw(img)
        rr(d, [60, TOP + 25, 660, TOP + 95], 20, WHITE); ctext(d, (360, TOP + 60), "WHERE WE ADVERTISE", F(32), NAVY)
        def ad_body(cx, cy):
            product_pack(d, cx, cy - 20, 0.38)
            ctext(d, (cx, cy + 60), "Buy 3, get 1", F(15), NAVY); ctext(d, (cx, cy + 82), "FREE!", F(18), CORAL)
        for cx, title, tm in ((130, "WhatsApp Status", .12), (360, "Social media", .35), (590, "Shop poster", .5)):
            a = ease((prog - tm) / .1)
            if a <= 0: continue
            cy = TOP + 300 + (1 - a) * 80
            if title == "Shop poster":
                rr(d, [cx - 95, cy - 150, cx + 95, cy + 150], 8, WHITE, outline=GOLD, width=5)
                ctext(d, (cx, cy - 125), "POSTER", F(16), NAVY); ad_body(cx, cy)
            else:
                phone(d, cx, cy, 1.0, title, lambda X, Y: ad_body(X, Y))
            rr(d, [cx - 105, TOP + 465, cx + 105, TOP + 500], 12, WHITE)
            ctext(d, (cx, TOP + 482), title, F(19), NAVY)
        b = ease((prog - .72) / .1)
        if b > 0:
            rr(d, [110, TOP + 540, 610, TOP + 640], 50, CORAL)
            ctext(d, (360, TOP + 578), "BUY 3, GET 1 FREE", F(36), WHITE)
            ctext(d, (360, TOP + 618), "(example offer)", F(18, False), WHITE)
        lower_third(d, "Maya")
    elif sc.startswith("story"):
        steps = {"story1": "1. Sarah sees the advert", "story2": "2. Favour finds her fit",
                 "story3": "3. Faith brings the stock", "story4": "4. Maya serves at the counter",
                 "story5": "5. Sarah tells a friend"}
        chip(d, 24, TOP + 24, "EXAMPLE", GOLD, NAVY, size=22)
        chip(d, 175, TOP + 24, steps[sc], NAVY, size=22)
        lower_third(d, s["sp"])
        if sc == "story2": chip(d, 470, TOP + 110, "Size: M", CORAL, size=30)
    return img

def render(t):
    s = seg_at(t)
    im = scene(s, t)
    # crossfade from previous segment over first 0.35 s
    i = segs.index(s)
    if i > 0 and t - s["t0"] < 0.35 and segs[i - 1]["sc"] != s["sc"]:
        prev = scene(segs[i - 1], t)
        im = Image.blend(prev, im, (t - s["t0"]) / 0.35)
    d = ImageDraw.Draw(im)
    header(d); caption(d, s, t); wave(d, t, s)
    if t < 0.5 or t > total - 1.0:
        k = max(0, min(1, min(t / .5, (total - t) / 1.0)))
        im = Image.blend(Image.new("RGB", (W, H), (0, 0, 0)), im, k)
    return im

if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        for tt in map(float, sys.argv[1:]):
            render(tt).save(os.path.join(D, f"rprev_{tt:05.1f}.png"))
        sys.exit()
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                          "-r", str(FPS), "-i", "-", "-i", AUDIO, "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                          "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", OUT],
                         stdin=subprocess.PIPE)
    for i in range(int(total * FPS)):
        p.stdin.write(render(i / FPS).tobytes())
    p.stdin.close(); p.wait()
    print("done", OUT)
