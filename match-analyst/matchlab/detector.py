"""Finds people and the ball in a frame with YOLOX (Apache-2.0), run by ONNX Runtime.

Players are only ~40 pixels tall in a wide shot, so the frame is cut into
overlapping tiles and every tile is searched at full detail."""
import hashlib
import os
import urllib.request

import cv2
import numpy as np

SIZE = 640
PERSON, BALL = 0, 32
_BASE = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/"
MODELS = {
    "fast": ("yolox_s.onnx", "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063"),
    "accurate": ("yolox_m.onnx", "21ff6cfdeb53b013bac2249599e55f00bff3cfdfdab37ed7a4620818c1d15b3f"),
}


def model_path(kind, folder):
    """Path of the model file, downloading and checking it the first time."""
    name, sha = MODELS[kind]
    path = os.path.join(folder, name)
    if os.path.exists(path):
        return path
    os.makedirs(folder, exist_ok=True)
    part = f"{path}.{os.getpid()}.part"
    digest = hashlib.sha256()
    with urllib.request.urlopen(_BASE + name, timeout=60) as src, open(part, "wb") as dst:
        while chunk := src.read(1 << 20):
            digest.update(chunk)
            dst.write(chunk)
    if digest.hexdigest() != sha:
        os.remove(part)
        raise RuntimeError(f"Downloaded model {name} failed its checksum")
    os.replace(part, path)
    return path


def _grid():
    cells, strides = [], []
    for s in (8, 16, 32):
        n = SIZE // s
        ys, xs = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
        cells.append(np.stack((xs, ys), 2).reshape(-1, 2))
        strides.append(np.full((n * n, 1), s))
    return np.concatenate(cells), np.concatenate(strides)


def _nms(boxes, overlap):
    if not len(boxes):
        return np.zeros((0, 5), np.float32)
    boxes = np.concatenate(boxes)
    if not len(boxes):
        return np.zeros((0, 5), np.float32)
    keep = cv2.dnn.NMSBoxes(boxes[:, :4].tolist(), boxes[:, 4].tolist(), 0.0, overlap)
    return boxes[np.asarray(keep).reshape(-1)].astype(np.float32)


def _drop_partial(boxes):
    """Removes boxes that lie inside a bigger box: half a player cut by a tile edge."""
    if len(boxes) < 2:
        return boxes
    x1, y1 = boxes[:, 0], boxes[:, 1]
    x2, y2 = x1 + boxes[:, 2], y1 + boxes[:, 3]
    area = boxes[:, 2] * boxes[:, 3]
    inter = (np.maximum(0, np.minimum(x2[:, None], x2) - np.maximum(x1[:, None], x1))
             * np.maximum(0, np.minimum(y2[:, None], y2) - np.maximum(y1[:, None], y1)))
    inside = (inter > 0.72 * area[:, None]) & (area[:, None] < area[None])
    return boxes[~inside.any(1)]


def tiles(width, height):
    """Overlapping square tiles that cover the frame."""
    side = min(height, max(SIZE, round(width / 2.7)))
    def starts(total):
        n = max(1, int(np.ceil((total - side) / (side * 0.88))) + 1)
        return np.linspace(0, total - side, n).astype(int)
    return [(x, y, side) for x in starts(width) for y in starts(height)]


class Detector:
    def __init__(self, path):
        import onnxruntime as ort
        available = ort.get_available_providers()
        providers = [p for p in ("CUDAExecutionProvider", "CPUExecutionProvider") if p in available]
        self.session = ort.InferenceSession(path, providers=providers)
        self.input = self.session.get_inputs()[0].name
        self.cells, self.strides = _grid()

    def _infer(self, tile):
        scale = SIZE / max(tile.shape[:2])
        small = cv2.resize(tile, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
        small = small[:SIZE, :SIZE]
        padded = np.full((SIZE, SIZE, 3), 114, np.uint8)
        padded[:small.shape[0], :small.shape[1]] = small
        out = self.session.run(None, {self.input: padded.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        centre = (out[:, :2] + self.cells) * self.strides
        wh = np.exp(out[:, 2:4]) * self.strides
        boxes = np.concatenate((centre - wh / 2, wh), 1) / scale
        return boxes, out[:, 4:5] * out[:, 5:]

    def __call__(self, frame):
        """Returns (people, balls), each an array of x, y, w, h, score."""
        height, width = frame.shape[:2]
        people, balls = [], []
        for x, y, side in tiles(width, height):
            boxes, scores = self._infer(frame[y:y + side, x:x + side])
            for cls, floor, out in ((PERSON, 0.3, people), (BALL, 0.05, balls)):
                keep = scores[:, cls] > floor
                b = boxes[keep] + (x, y, 0, 0)
                out.append(np.column_stack((b, scores[keep, cls])))
        return _drop_partial(_nms(people, 0.55)), _nms(balls, 0.3)
