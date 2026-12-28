"""Player and ball detection with RF-DETR (Apache-2.0) through ONNX Runtime."""
import hashlib
import os
import urllib.request

import cv2
import numpy as np
import onnxruntime as ort

from ..config import MODEL_PATH, MODEL_SHA256, MODEL_URL, THREADS

PERSON, BALL = 1, 37
SIZE = 576
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def ensure_model():
    if MODEL_PATH.exists():
        return MODEL_PATH
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = MODEL_PATH.with_suffix(f".{os.getpid()}.part")
    urllib.request.urlretrieve(MODEL_URL, tmp)
    digest = hashlib.sha256(tmp.read_bytes()).hexdigest()
    if digest != MODEL_SHA256:
        tmp.unlink()
        raise RuntimeError("Detection model download is corrupt (checksum mismatch)")
    tmp.replace(MODEL_PATH)
    return MODEL_PATH


def nms(boxes, scores, thr=0.6):
    """Suppress duplicates. Also drops a box mostly contained in a better one,
    which happens when a player is cut by a tile edge."""
    order, keep = np.argsort(-scores), []
    area = (boxes[:, 2:] - boxes[:, :2]).prod(1)
    while len(order):
        i, rest = order[0], order[1:]
        keep.append(i)
        lt = np.maximum(boxes[i, :2], boxes[rest, :2])
        rb = np.minimum(boxes[i, 2:], boxes[rest, 2:])
        inter = np.clip(rb - lt, 0, None).prod(1)
        iou = inter / (area[i] + area[rest] - inter + 1e-9)
        inside = inter / (np.minimum(area[i], area[rest]) + 1e-9)
        order = rest[(iou < thr) & (inside < 0.85)]
    return np.array(keep, int)


def merge_balls(B, near=12):
    keep = []
    for i in np.argsort(-B[:, 2]):
        if all(np.hypot(*(B[i, :2] - B[j, :2])) > near for j in keep):
            keep.append(i)
    return B[keep[:8]]


class Detector:
    def __init__(self, tiles=2):
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = THREADS
        want = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        have = ort.get_available_providers()
        self.sess = ort.InferenceSession(str(ensure_model()), opts,
                                         providers=[p for p in want if p in have])
        self.names = [o.name for o in self.sess.get_outputs()]
        self.tiles = tiles

    def _infer(self, rgb):
        inp = ((rgb.astype(np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]
        out = dict(zip(self.names, self.sess.run(None, {"pixel_values": inp})))
        return 1 / (1 + np.exp(-out["logits"][0])), out["pred_boxes"][0]

    def zoom(self, frame, cx, cy):
        """Look closely around one spot for the ball. -> Mx3 (cx,cy,score)"""
        h, w = frame.shape[:2]
        z = min(int(w * 0.22), h)
        x0, y0 = int(np.clip(cx - z / 2, 0, w - z)), int(np.clip(cy - z / 2, 0, h - z))
        prob, b = self._infer(cv2.resize(frame[y0:y0 + z, x0:x0 + z], (SIZE, SIZE))[:, :, ::-1])
        k = prob[:, BALL] > 0.12
        return merge_balls(np.c_[b[k, :2] * z + [x0, y0], prob[k, BALL]])

    def __call__(self, frame):
        """-> players Nx5 (x1,y1,x2,y2,score), balls Mx3 (cx,cy,score)"""
        h, w = frame.shape[:2]
        n, ov = self.tiles, 0.12
        tw = int(w / (n - (n - 1) * ov))
        xs = [min(int(i * tw * (1 - ov)), w - tw) for i in range(n)]
        P, B = [], []
        for x0 in xs:
            tile = cv2.resize(frame[:, x0:x0 + tw], (SIZE, SIZE))[:, :, ::-1]
            prob, b = self._infer(tile)
            xy = np.c_[b[:, 0] - b[:, 2] / 2, b[:, 1] - b[:, 3] / 2,
                       b[:, 0] + b[:, 2] / 2, b[:, 1] + b[:, 3] / 2]
            xy = xy * [tw, h, tw, h] + [x0, 0, x0, 0]
            k = prob[:, PERSON] > 0.2
            P.append(np.c_[xy[k], prob[k, PERSON]])
            k = prob[:, BALL] > 0.08
            B.append(np.c_[(xy[k, :2] + xy[k, 2:]) / 2, prob[k, BALL]])
        P, B = np.concatenate(P), np.concatenate(B)
        P = P[nms(P[:, :4], P[:, 4])]
        return P, merge_balls(B)
