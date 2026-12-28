"""Stage 2: finds people in one image with YOLOX (Apache-2.0), run by ONNX Runtime."""
import hashlib
import os
import urllib.request

import cv2
import numpy as np

SIZE = 640
PERSON = 0
LOWEST_SCORE = 0.1      # weak boxes are kept: the tracker uses them for people it already knows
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
    print(f"Downloading the {kind} model (first time only)...")
    os.makedirs(folder, exist_ok=True)
    part = f"{path}.{os.getpid()}.part"
    digest = hashlib.sha256()
    try:
        with urllib.request.urlopen(_BASE + name, timeout=60) as src, open(part, "wb") as dst:
            while chunk := src.read(1 << 20):
                digest.update(chunk)
                dst.write(chunk)
        if digest.hexdigest() != sha:
            raise RuntimeError(f"Downloaded model {name} failed its checksum")
        os.replace(part, path)
    finally:
        if os.path.exists(part):
            os.remove(part)
    return path


class Detector:
    def __init__(self, path):
        import onnxruntime as ort
        available = ort.get_available_providers()
        providers = [p for p in ("CUDAExecutionProvider", "CPUExecutionProvider") if p in available]
        self.session = ort.InferenceSession(path, providers=providers)
        self.input = self.session.get_inputs()[0].name
        cells, strides = [], []
        for s in (8, 16, 32):
            n = SIZE // s
            ys, xs = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
            cells.append(np.stack((xs, ys), 2).reshape(-1, 2))
            strides.append(np.full((n * n, 1), s))
        self.cells, self.strides = np.concatenate(cells), np.concatenate(strides)

    def __call__(self, frame):
        """Returns an (n, 5) array: x1, y1, x2, y2, score for each person."""
        height, width = frame.shape[:2]
        scale = SIZE / max(height, width)
        small = cv2.resize(frame, (min(SIZE, round(width * scale)), min(SIZE, round(height * scale))))
        padded = np.full((SIZE, SIZE, 3), 114, np.uint8)
        padded[:small.shape[0], :small.shape[1]] = small
        out = self.session.run(None, {self.input: padded.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        scores = out[:, 4] * out[:, 5 + PERSON]
        keep = scores > LOWEST_SCORE
        out, scores = out[keep], scores[keep]
        if not len(out):
            return np.zeros((0, 5))
        centre = (out[:, :2] + self.cells[keep]) * self.strides[keep] / scale
        size = np.exp(out[:, 2:4]) * self.strides[keep] / scale
        corner = centre - size / 2
        # Several boxes usually land on the same person: keep the best one.
        best = cv2.dnn.NMSBoxes(np.hstack((corner, size)).tolist(), scores.tolist(), 0.0, 0.6)
        best = np.asarray(best).reshape(-1).astype(int)
        boxes = np.hstack((corner, corner + size))[best].clip(0, (width, height, width, height))
        return np.column_stack((boxes, scores[best]))
