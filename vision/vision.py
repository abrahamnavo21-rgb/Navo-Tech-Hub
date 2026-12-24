#!/usr/bin/env python3
"""Computer vision video maker.

Finds the person in a talking-to-camera video, tracks the face, eyes, head and
shoulders in every frame, then draws the results on the video. It can also show
an illustration of the inside of the body that follows the person as they move.

    python vision.py me.mp4 out.mp4 --captions me.srt --inside 17 28 --scan 28 33.6

Everything runs on this computer. The video is not uploaded anywhere.
"""
import argparse
import re
import subprocess
import tempfile
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
FPS = 30
OUT_W = 1080
MODEL_URL = "https://storage.googleapis.com/mediapipe-models/"
MODELS = {
    "face_landmarker.task": "face_landmarker/face_landmarker/float16/1/",
    "pose_landmarker_full.task": "pose_landmarker/pose_landmarker_full/float16/1/",
    "selfie_segmenter.tflite": "image_segmenter/selfie_segmenter/float16/1/",
}
INK, PAPER = np.array([52, 34, 18.]), np.array([255, 250, 240.])  # BGR
CYAN, CORAL = (240, 200, 60), (92, 106, 255)
NIGHT = np.array([38, 22, 10], np.float32)
BLINK_ON, BLINK_OFF = .5, .35


# ---------- finding things in the video ----------

def model(name):
    path = HERE / "models" / name
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        print("Downloading", name)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(MODEL_URL + MODELS[name] + name, part)
        part.rename(path)
    return str(path)


def smooth(a, sigma):
    """Gaussian smoothing over time, so the drawing does not shake."""
    r = int(sigma * 3) + 1
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sigma ** 2))
    k /= k.sum()
    pad = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)])
    return sum(w * pad[i:len(a) + i] for i, w in enumerate(k))


def count_blinks(score):
    """Running total of blinks. Two thresholds stop one blink counting twice."""
    total, closed, out = 0, False, []
    for s in score:
        if not closed and s > BLINK_ON:
            closed, total = True, total + 1
        elif closed and s < BLINK_OFF:
            closed = False
        out.append(total)
    return np.array(out)


def fill_gaps(rows):
    """Use the nearest earlier (or first) detection where one is missing."""
    good = next((r for r in rows if r is not None), None)
    if good is None:
        raise SystemExit("No person with a visible face and shoulders was found in this video.")
    out = []
    for r in rows:
        good = r if r is not None else good
        out.append(good)
    return np.array(out, np.float32)


def analyse(path):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision as v

    def opts(cls, name, **kw):
        return cls(base_options=BaseOptions(model_asset_path=model(name)),
                   running_mode=v.RunningMode.VIDEO, **kw)

    cap = cv2.VideoCapture(str(path))
    face, blink, turn, body, masks, found = [], [], [], [], [], 0
    with v.FaceLandmarker.create_from_options(opts(
            v.FaceLandmarkerOptions, "face_landmarker.task", output_face_blendshapes=True,
            output_facial_transformation_matrixes=True)) as fl, \
         v.PoseLandmarker.create_from_options(opts(
             v.PoseLandmarkerOptions, "pose_landmarker_full.task")) as pl, \
         v.ImageSegmenter.create_from_options(opts(
             v.ImageSegmenterOptions, "selfie_segmenter.tflite")) as sg:
        n = 0
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            h, w = frame.shape[:2]
            small = cv2.resize(frame, (432, round(432 * h / w)), interpolation=cv2.INTER_AREA)
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(small, cv2.COLOR_BGR2RGB))
            t = n * 1000 // FPS
            f, b, s = fl.detect_for_video(img, t), pl.detect_for_video(img, t), sg.segment_for_video(img, t)
            if f.face_landmarks:
                found += 1
                face.append([(q.x * w, q.y * h) for q in f.face_landmarks[0]])
                shape = {c.category_name: c.score for c in f.face_blendshapes[0]}
                blink.append((shape["eyeBlinkLeft"] + shape["eyeBlinkRight"]) / 2)
                m = f.facial_transformation_matrixes[0]
                turn.append(np.degrees(np.arctan2(m[0, 2], m[2, 2])))
            else:
                for x in (face, blink, turn):
                    x.append(None)
            body.append([(b.pose_landmarks[0][i].x * w, b.pose_landmarks[0][i].y * h) for i in (12, 11)]
                        if b.pose_landmarks else None)
            m = np.squeeze(s.confidence_masks[-1].numpy_view())
            masks.append((cv2.resize(m, (w // 4, h // 4), interpolation=cv2.INTER_AREA) * 255).astype(np.uint8))
            n += 1
    if not n:
        raise SystemExit("Could not read any frames from this video.")
    blink = fill_gaps(blink)
    return dict(face=smooth(fill_gaps(face), .8), blink=blink, blinks=count_blinks(blink),
                turn=smooth(fill_gaps(turn), 3),
                body=smooth(fill_gaps(body), 7), masks=np.array(masks), found=np.array(found), size=np.array([w, h]))


# ---------- drawing ----------

def ease(t, start, length):
    x = float(np.clip((t - start) / length, 0, 1))
    return x * x * (3 - 2 * x)


def between(t, start, end, fade=.4):
    return ease(t, start, fade) * (1 - ease(t, end - fade, fade))


def read_srt(path):
    def sec(s):
        h, m, r = s.replace(",", ".").split(":")
        return int(h) * 3600 + int(m) * 60 + float(r)
    out = []
    for block in re.split(r"\n\s*\n", Path(path).read_text(encoding="utf-8-sig").replace("\r", "").strip()):
        lines = block.split("\n")
        i = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if i is not None:
            a, b = lines[i].split("-->")
            out.append((sec(a.strip()), sec(b.strip().split()[0]), " ".join(lines[i + 1:])))
    return out


class Painter:
    def __init__(self, data, args):
        from mediapipe.tasks.python.vision import FaceLandmarksConnections as C
        self.d, self.a = data, args
        self.k = OUT_W / data["size"][0]
        self.W, self.H = OUT_W, int(round(data["size"][1] * self.k / 2)) * 2
        self.captions = read_srt(args.captions) if args.captions else []
        pairs = lambda c: np.array([(e.start, e.end) for e in c])
        self.mesh = pairs(C.FACE_LANDMARKS_TESSELATION)
        self.lines = [pairs(c) for c in (C.FACE_LANDMARKS_LIPS, C.FACE_LANDMARKS_LEFT_EYE, C.FACE_LANDMARKS_RIGHT_EYE,
                                         C.FACE_LANDMARKS_LEFT_EYEBROW, C.FACE_LANDMARKS_RIGHT_EYEBROW,
                                         C.FACE_LANDMARKS_FACE_OVAL)]
        self.art = {n: self.load(n) for n in ("torso", "heart")}
        self.fonts, self.text_cache = {}, {}

    @staticmethod
    def load(name):
        im = cv2.imread(str(HERE / "art" / f"{name}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
        im[..., :3] *= im[..., 3:] / 255  # premultiplied, so edges stay clean when resized
        return im

    # text ---------------------------------------------------------------
    def text(self, img, s, xy, size, color, alpha=1, bold=False, anchor="l"):
        if alpha <= .01:
            return
        key = (s, size, bold)
        if key not in self.text_cache:
            if (size, bold) not in self.fonts:
                f = HERE / "fonts" / f"barlow-semi-condensed-latin-{600 if bold else 500}-normal.woff"
                self.fonts[size, bold] = ImageFont.truetype(str(f), size)
            font = self.fonts[size, bold]
            box = font.getbbox(s)
            im = Image.new("L", (box[2] + 4, sum(font.getmetrics()) + 4))
            ImageDraw.Draw(im).text((2, 2), s, fill=255, font=font)
            self.text_cache[key] = np.asarray(im, np.float32) / 255
        m = self.text_cache[key]
        x = int(xy[0] - {"l": 0, "c": m.shape[1] / 2, "r": m.shape[1]}[anchor])
        y = int(xy[1])
        x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + m.shape[1], self.W), min(y + m.shape[0], self.H)
        if x1 <= x0 or y1 <= y0:
            return
        a = (m[y0 - y:y1 - y, x0 - x:x1 - x] * alpha)[..., None]
        img[y0:y1, x0:x1] = (img[y0:y1, x0:x1] * (1 - a) + np.array(color, np.float32) * a).astype(np.uint8)

    @staticmethod
    def segs(layer, pts, pairs, color, width):
        q = np.round(pts[pairs] * 16).astype(np.int32)
        cv2.polylines(layer, list(q), False, color, width, cv2.LINE_AA, 4)

    # layers -------------------------------------------------------------
    def warp(self, art, centre, scale, angle, pivot):
        c, s = np.cos(angle) * scale, np.sin(angle) * scale
        m = np.array([[c, -s, 0], [s, c, 0]], np.float32)
        m[:, 2] = np.array(centre) - m[:, :2] @ np.array(pivot, np.float32)
        return cv2.warpAffine(art, m, (self.W, self.H), flags=cv2.INTER_AREA if scale < .5 else cv2.INTER_LINEAR)

    def inside(self, i, t):
        """The anatomy illustration, moved and turned to match the shoulders."""
        r, l = self.d["body"][i] * self.k
        mid, vec = (r + l) / 2, l - r
        width, angle = float(np.hypot(*vec)), float(np.arctan2(vec[1], vec[0]))
        s = width / 900
        breath = 1 + .012 * np.sin(t * 2 * np.pi / 4)
        layer = self.warp(self.art["torso"], mid, s * breath, angle, (700, 200))
        phase = (t * 1.15) % 1
        beat = 1 + .07 * np.exp(-((phase - .1) / .06) ** 2) + .04 * np.exp(-((phase - .32) / .07) ** 2)
        down = np.array([-np.sin(angle), np.cos(angle)])
        spot = mid + vec * .055 + down * width * .36
        h = self.warp(self.art["heart"], spot, s * .66 * beat, angle, (262, 290))
        layer = layer * (1 - h[..., 3:] / 255 * .96) + h * .96
        return layer, spot, width, mid

    def frame(self, img, i):
        t, a, d = i / FPS, self.a, self.d
        img = cv2.resize(img, (self.W, self.H), interpolation=cv2.INTER_CUBIC)
        pts = d["face"][i] * self.k
        mask = cv2.GaussianBlur(cv2.resize(d["masks"][i], (self.W, self.H), interpolation=cv2.INTER_CUBIC), (0, 0), 4)
        end = len(d["blink"]) / FPS
        i0, i1 = a.inside or (end + 9, end + 9)
        s0, s1 = a.scan or (i1, i1)
        last = max(i1, s1)
        dark = ease(t, i0, 1.6) * (1 - ease(t, last, .7))
        ink = INK * (1 - dark) + PAPER * dark

        # 1. darken the picture so the inside layer can be seen
        wipe = None
        if dark > .003:
            wipe = -.05 * self.H + 1.1 * self.H * ease(t, i0, 2.2)
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)[..., None]
            m = mask.astype(np.float32)[..., None] / 255
            deep = NIGHT + gray * np.array([.42, .34, .27], np.float32) * (.35 + 1.15 * m)
            img = (img * (1 - dark) + deep * dark).astype(np.uint8)

        # 2. outline of the person
        out_a = between(t, .5, i0 + 1 if a.inside else end, .6) + .55 * dark * (t > i0 + 1)
        if out_a > .01:
            cs, _ = cv2.findContours((mask > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            if cs:
                c = max(cs, key=cv2.contourArea)[:, 0].astype(np.float32)
                c = np.stack([np.convolve(np.pad(c[:, j], 12, "wrap"), np.ones(25) / 25, "valid") for j in (0, 1)], 1)
                edge = (c[:, 0] > 12) & (c[:, 0] < self.W - 12) & (c[:, 1] < self.H - 12)
                q = c[::4]
                keep = edge[::4]
                idx = np.array([(j, j + 1) for j in range(len(q) - 1) if keep[j] and keep[j + 1]])
                n = int(len(idx) * ease(t, .5, 1.8))
                if n:
                    layer = img.copy()
                    self.segs(layer, q, idx[:n], CYAN if dark > .5 else (190, 120, 20), 4)
                    img = cv2.addWeighted(layer, min(out_a, 1) * .85, img, 1 - min(out_a, 1) * .85, 0)

        # 3. face mesh, spreading out from the nose
        mesh_a = ease(t, 2.4, .5) * (1 - .55 * dark) * (1 - ease(t, end - 1.2, .8))
        if mesh_a > .01:
            layer = img.copy()
            dist = np.hypot(*(pts - pts[1]).T)
            on = dist < dist.max() * 1.02 * ease(t, 2.4, 1.6)
            sel = lambda p: p[on[p[:, 0]] & on[p[:, 1]]]
            self.segs(layer, pts, sel(self.mesh), (235, 225, 205), 1)
            img = cv2.addWeighted(layer, mesh_a * .42, img, 1 - mesh_a * .42, 0)
            layer = img.copy()
            for p in self.lines:
                self.segs(layer, pts, sel(p), CYAN, 3)
            for eye in ((468, 469), (473, 474)):
                if on[eye[0]] and d["blink"][i] < BLINK_OFF:
                    rad = np.hypot(*(pts[eye[0]] - pts[eye[1]]))
                    cv2.circle(layer, tuple(np.round(pts[eye[0]] * 16).astype(int).tolist()), int(rad * 16), PAPER.tolist(), 3, cv2.LINE_AA, 4)
            img = cv2.addWeighted(layer, mesh_a * .9, img, 1 - mesh_a * .9, 0)

        # 4. shoulders, and the direction the face points
        sh_a = between(t, 4.2, min(i0 + .5, end - .4), .5)
        if sh_a > .01:
            layer = img.copy()
            b = np.round(d["body"][i] * self.k).astype(int)
            cv2.line(layer, tuple(b[0].tolist()), tuple(b[1].tolist()), PAPER.tolist(), 4, cv2.LINE_AA)
            for q in b:
                cv2.circle(layer, tuple(q.tolist()), 15, CYAN, -1, cv2.LINE_AA)
                cv2.circle(layer, tuple(q.tolist()), 15, PAPER.tolist(), 4, cv2.LINE_AA)
            img = cv2.addWeighted(layer, sh_a, img, 1 - sh_a, 0)

        # 5. inside the body
        in_a = dark if t < last else 0
        if in_a > .01:
            layer, heart, width, mid = self.inside(i, t)
            show = np.ones((self.H, self.W), np.float32)
            rows = np.arange(self.H, dtype=np.float32)
            if t < i0 + 2.2:
                show *= np.clip((wipe - rows) / 40, 0, 1)[:, None]
            scan = ease(t, s0, .5) if a.scan else 0
            if scan:
                # only what is inside the moving scanner window can be seen
                p = (t - s0) / (s1 - s0)
                cy = mid[1] + width * (.29 - .27 * np.cos(p * 2 * np.pi * 1.5))
                half = width * .24
                band = np.clip((half - abs(rows - cy)) / 6, 0, 1)
                show *= (1 - scan + scan * band)[:, None]
            show *= np.clip(mask.astype(np.float32) / 160, 0, 1)
            al = layer[..., 3:] / 255 * show[..., None]
            img = (img * (1 - al) + layer[..., :3] * show[..., None]).clip(0, 255)
            glow = cv2.resize(layer[..., :3] * show[..., None], None, fx=.125, fy=.125, interpolation=cv2.INTER_AREA)
            glow = cv2.resize(cv2.GaussianBlur(glow, (0, 0), 5), (self.W, self.H), interpolation=cv2.INTER_LINEAR)
            img = (img + glow * .35).clip(0, 255).astype(np.uint8)
            if t < i0 + 2.2 and 0 < wipe < self.H:
                cv2.line(img, (0, int(wipe)), (self.W, int(wipe)), CYAN, 4, cv2.LINE_AA)
            if scan > .5:
                y0, y1 = int(cy - half), int(cy + half)
                for y, dy in ((y0, 60), (y1, -60)):
                    for x, dx in ((36, 60), (self.W - 36, -60)):
                        cv2.polylines(img, [np.array([(x + dx, y), (x, y), (x, y + dy)])], False, CYAN, 6, cv2.LINE_AA)
            lab = between(t, i0 + 2.4, s0 if a.scan else last, .4)
            if lab > .01:
                self.label(img, "Lungs", mid + np.array([-.25, .20]) * width, (56, mid[1] - .28 * width), lab, "l")
                self.label(img, "Heart", heart + np.array([.08, 0]) * width, (self.W - 56, mid[1] - .28 * width), lab, "r")
            self.text(img, "Illustration, not a medical scan", (self.W / 2, self.H * .032), 36, PAPER, dark, anchor="c")

        # 6. live measurements
        self.readout(img, i, t, ink, between(t, 4.2, min(i0 + .6, end - .4), .5))

        # 7. captions
        for c0, c1, s in self.captions:
            c_a = between(t, c0 - .1, c1 + .1, .15)
            if c_a > .01:
                self.caption(img, s, c_a)
        return img

    def label(self, img, s, target, at, alpha, side):
        layer = img.copy()
        x, y = at
        target = tuple(np.round(target).astype(int).tolist())
        bend = (int(x + (70 if side == "l" else -70)), int(y + 74))
        cv2.line(layer, bend, target, PAPER.tolist(), 3, cv2.LINE_AA)
        cv2.circle(layer, target, 9, PAPER.tolist(), -1, cv2.LINE_AA)
        cv2.addWeighted(layer, alpha, img, 1 - alpha, 0, img)
        self.text(img, s, at, 54, PAPER, alpha, True, side)

    def readout(self, img, i, t, ink, alpha):
        if alpha <= .01:
            return
        d = self.d
        turn, p = d["turn"][i], d["face"][i]
        gap = np.hypot(*(p[13] - p[14])) / np.hypot(*(p[61] - p[291]))  # lip gap / mouth width
        way = "Facing camera" if abs(turn) < 4 else f"{abs(turn):.0f}° to {'their left' if turn > 0 else 'their right'}"
        cells = [("Head", way), ("Eyes", "Closed" if d["blink"][i] > BLINK_ON else "Open"),
                 ("Blinks", str(int(d["blinks"][i]))), ("Mouth", "Open" if gap > .06 else "Closed")]
        for (name, value), x in zip(cells, (.055, .43, .64, .82)):
            self.text(img, name, (self.W * x, self.H * .045), 36, ink, alpha * .8)
            self.text(img, value, (self.W * x, self.H * .062), 50, ink, alpha, True)

    def caption(self, img, s, alpha):
        lines, cur = [], ""
        for w in s.split():
            if len(cur) + len(w) > 33 and cur:
                lines.append(cur)
                cur = w
            else:
                cur = (cur + " " + w).strip()
        lines.append(cur)
        y1 = int(self.H * .955)
        y0 = y1 - 84 * len(lines) - 36
        wide = max(self.width(l) for l in lines) / 2 + 40
        x0, x1 = int(self.W / 2 - wide), int(self.W / 2 + wide)
        box = img[y0:y1, x0:x1].astype(np.float32)
        img[y0:y1, x0:x1] = (box * (1 - .82 * alpha) + NIGHT * .82 * alpha).astype(np.uint8)
        for n, l in enumerate(lines):
            self.text(img, l, (self.W / 2, y0 + 12 + 84 * n), 68, PAPER, alpha, True, "c")

    def width(self, s):
        f = HERE / "fonts" / "barlow-semi-condensed-latin-600-normal.woff"
        return ImageFont.truetype(str(f), 68).getlength(s)


# ---------- putting it together ----------

def ffmpeg(*args, **kw):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True, **kw)


def render_part(job):
    src, data_path, args, start, stop, out = job
    cv2.setNumThreads(1)
    data = dict(np.load(data_path))
    painter = Painter(data, args)
    cap = cv2.VideoCapture(str(src))
    cap.set(cv2.CAP_PROP_POS_FRAMES, start)
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{painter.W}x{painter.H}",
         "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
         "-threads", "1", str(out)], stdin=subprocess.PIPE)
    for i in range(start, stop):
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError(f"Could not read frame {i}")
        enc.stdin.write(painter.frame(frame, i).tobytes())
    enc.stdin.close()
    if enc.wait():
        raise RuntimeError("ffmpeg could not write the video")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("output")
    ap.add_argument("--captions", help="subtitles to show (.srt)")
    ap.add_argument("--inside", nargs=2, type=float, metavar=("START", "END"), help="seconds to show inside the body")
    ap.add_argument("--scan", nargs=2, type=float, metavar=("START", "END"), help="seconds to show the scanner window")
    ap.add_argument("--cache", help="keep the measurements in this .npz file and reuse them next time")
    ap.add_argument("--still", type=float, action="append", help="only save a picture at this second (repeatable)")
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    if args.scan and not args.inside:
        ap.error("--scan needs --inside")
    if args.cache and not args.cache.endswith(".npz"):
        ap.error("--cache must end in .npz")

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        src = tmp / "in.mp4"
        # phones record at an uneven frame rate; make it even so sound and drawing line up
        ffmpeg("-i", args.video, "-vf", f"fps={FPS},scale=720:-2", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", 14, src)
        data_path = Path(args.cache) if args.cache else tmp / "data.npz"
        if not data_path.exists():
            print("Tracking...")
            np.savez(data_path, **analyse(src))
        data = dict(np.load(data_path))
        n = len(data["blink"])
        print(f"{n} frames, face found in {int(data['found'])}, {int(data['blinks'][-1])} blinks")
        if args.still:
            painter, cap = Painter(data, args), cv2.VideoCapture(str(src))
            for s in args.still:
                i = min(int(s * FPS), n - 1)
                cap.set(cv2.CAP_PROP_POS_FRAMES, i)
                cv2.imwrite(f"{Path(args.output).with_suffix('')}-{s:g}.jpg", painter.frame(cap.read()[1], i))
            return
        print("Drawing...")
        cuts = np.linspace(0, n, args.jobs + 1).astype(int)
        jobs = [(src, data_path, args, int(a), int(b), tmp / f"{k}.mp4") for k, (a, b) in enumerate(zip(cuts, cuts[1:])) if b > a]
        with ProcessPoolExecutor(args.jobs) as pool:
            parts = list(pool.map(render_part, jobs))
        (tmp / "list.txt").write_text("".join(f"file '{p}'\n" for p in parts))
        ffmpeg("-f", "concat", "-safe", 0, "-i", tmp / "list.txt", "-i", args.video, "-map", "0:v", "-map", "1:a?",
               "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", args.output)
    print("Saved", args.output)


if __name__ == "__main__":
    main()
