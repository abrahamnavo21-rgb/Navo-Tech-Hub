"""Shrink the model for phones, find the score each problem must pass, and measure the result.

    python evaluate.py WORK_FOLDER        writes ../model/leaf.onnx and ../model/model.json

The lines are chosen on the calibration photos. Everything reported is measured on photos
the model and the lines have never seen. decide() here matches js/triage.js.
"""
import hashlib, json, re, sys, tempfile
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import timm
import torch
from onnx import helper, numpy_helper

from data import BURST, NAMES, load
from train import BACKBONE, MEAN, STD

OUT = Path(__file__).parent.parent / "model"
CROPS = ("cassava", "maize", "tomato")
TARGET = .85     # a named problem must be right at least this often, counting bad luck (lowest believable rate)
MIN_CROP = .6    # how sure the model must be that this is the crop the farmer picked
MIN_BURSTS = 3   # a problem needs this many separate groups of photos before it can earn a line
MIN_TEST = .8     # a crop must do this well on unseen photos (lowest believable rate), or its photo check is off
FLOOR = .6       # no line goes below this


class Phone(torch.nn.Module):
    """Takes plain picture bytes, so the phone code has no colour maths to get wrong."""
    def __init__(self, net):
        super().__init__()
        self.net = net
        self.register_buffer("mean", MEAN * 255), self.register_buffer("std", STD * 255)

    def forward(self, picture):
        return self.net((picture.permute(0, 3, 1, 2).float() - self.mean) / self.std)


def looks(images):
    """The three looks: normal, mirrored, closer. images: N x 256 x 256 x 3 bytes."""
    images = np.asarray(images)
    normal = images[:, 16:240, 16:240]
    x = torch.from_numpy(images[:, 40:216, 40:216].copy()).permute(0, 3, 1, 2).float()
    near = torch.nn.functional.interpolate(x, size=224, mode="bilinear", align_corners=False)
    return np.stack([normal, normal[:, :, ::-1], near.round().byte().permute(0, 2, 3, 1).numpy()], 1)


def export(work):
    net = timm.create_model(BACKBONE, num_classes=len(NAMES))
    net.load_state_dict(torch.load(Path(work) / "model.pt"))
    tmp = Path(tempfile.mkdtemp())
    torch.onnx.export(Phone(net).eval(), (torch.zeros(1, 224, 224, 3, dtype=torch.uint8),), tmp / "a.onnx", dynamo=False,
                      input_names=["picture"], output_names=["scores"], dynamic_axes={"picture": {0: "n"}, "scores": {0: "n"}}, opset_version=17)
    # Keep the weights as whole numbers (a quarter of the size) but calculate in full detail.
    # Shrinking the calculation too lost 7 points of accuracy.
    model = onnx.load(tmp / "a.onnx")
    graph, nodes = model.graph, []
    used = {n.input[1]: 0 for n in graph.node if n.op_type in ("Conv", "Gemm")}
    for w in [w for w in graph.initializer if w.name in used and len(w.dims) > 1]:
        x = numpy_helper.to_array(w)
        scale = np.maximum(np.abs(x).reshape(len(x), -1).max(1) / 127, 1e-9).astype(np.float32)
        small = np.round(x / scale.reshape(-1, *[1] * (x.ndim - 1))).astype(np.int8)
        graph.initializer.remove(w)
        graph.initializer.extend([numpy_helper.from_array(small, w.name + "_i"), numpy_helper.from_array(scale, w.name + "_s"),
                                  numpy_helper.from_array(np.zeros(len(x), np.int8), w.name + "_z")])
        nodes.append(helper.make_node("DequantizeLinear", [w.name + "_i", w.name + "_s", w.name + "_z"], [w.name], axis=0))
    for n in reversed(nodes):
        graph.node.insert(0, n)
    onnx.checker.check_model(model)
    OUT.mkdir(exist_ok=True)
    onnx.save(model, OUT / "leaf.onnx")
    return tmp / "a.onnx"


def scores(file, images, rows=None):
    run = ort.InferenceSession(str(file), providers=["CPUExecutionProvider"])
    rows, out = np.arange(len(images)) if rows is None else rows, []
    for k in range(0, len(rows), 32):
        v = looks(images[rows[k:k + 32]])
        out.append(run.run(None, {"picture": v.reshape(-1, 224, 224, 3)})[0].reshape(len(v), 3, -1))
    return np.concatenate(out)


def softmax(x, heat):
    e = np.exp((x - x.max(-1, keepdims=True)) / heat)
    return e / e.sum(-1, keepdims=True)


def look_up(raw, crop, heat):
    views = softmax(raw, heat)
    p, mine = views.mean(1), np.array([k for k, n in enumerate(NAMES) if n.startswith(crop + ".")])
    top = mine[p[:, mine].argmax(1)]
    agree = (views[:, :, mine].max(2) <= np.take_along_axis(views, top[:, None, None], 2)[:, :, 0]).all(1)
    return p[:, mine].sum(1) >= MIN_CROP, top, p[np.arange(len(p)), top], agree


def decide(raw, crop, heat, lines):
    """level and top problem for each photo"""
    ok, top, score, agree = look_up(raw, crop, heat)
    line = np.array([9. if lines.get(n) is None else lines[n] for n in NAMES])
    sure = ok & agree & (score >= line[top])
    healthy = np.array([n.endswith(".healthy") for n in NAMES])[top]
    return np.where(~ok, "wrong_subject", np.where(~sure, "unsure", np.where(healthy, "no_problem", "likely"))), top


def lowest(good, n):
    z, r = 1.96, good / n
    return (r + z * z / 2 / n - z * np.sqrt(r * (1 - r) / n + z * z / 4 / n / n)) / (1 + z * z / n)


def find_lines(raw, label, burst, heat):
    """burst: which run of photos each one came from. Many photos of one plant prove little."""
    lines = {}
    for crop in CROPS:
        rows = np.array([NAMES[k].startswith(crop) for k in label])
        ok, top, score, agree = look_up(raw[rows], crop, heat)
        for k, name in enumerate(NAMES):
            if not name.startswith(crop):
                continue
            m = ok & agree & (top == k)
            s, good = score[m], label[rows][m] == k
            lines[name] = None
            if name.endswith(".something_else") or len(set(burst[label == k])) < MIN_BURSTS:
                continue
            for t in np.arange(FLOOR, .99, .01):
                n = (s >= t).sum()
                if n < 20:
                    break
                if lowest(good[s >= t].sum(), n) >= TARGET:
                    lines[name] = round(float(t), 2)
                    break
    return lines


def report(raw, truth, crop, heat, lines):
    """Count what a farmer would have been told"""
    level, top = decide(raw, crop, heat, lines)
    told, healthy = level == "likely", NAMES.index(crop + ".healthy")
    sick, r = truth != healthy, lambda a, b: round(float(a.sum() / max(1, b.sum())), 3)
    return {"photos": len(truth), "named": int(told.sum()), "named_right": int((top == truth)[told].sum()),
            "unsure": int(np.isin(level, ["unsure", "wrong_subject"]).sum()), "sick": int(sick.sum()),
            "sick_told_no_problem": int((sick & (level == "no_problem")).sum()),
            "healthy": int((~sick).sum()), "healthy_told_sick": int((~sick & told).sum()),
            "right_when_named": r(told & (top == truth), told), "right_if_forced_to_answer": r(top == truth, truth > -2)}


def main(work):
    sets = load(work)
    cx, bx, nx = (sets[n][0] for n in ("ccmt", "beans", "nette"))
    use = np.load(Path(work) / "split.npz")
    label = use["label"]
    full, small = export(work), OUT / "leaf.onnx"
    cal, test = scores(small, cx, use["cal"]), scores(small, cx, use["test"])
    yc, yt = label[use["cal"]], label[use["test"]]
    big = scores(full, cx, use["test"])
    print("accuracy before / after shrinking:", (big[:, 0].argmax(1) == yt).mean(), (test[:, 0].argmax(1) == yt).mean())

    heat = min(np.arange(.5, 3, .05), key=lambda t: -np.log(softmax(cal, t).mean(1)[np.arange(len(yc)), yc] + 1e-9).mean())
    burst = np.array([int(re.search(r"\d+", sets["ccmt"][1][i][2]).group()) // BURST for i in use["cal"]])
    lines = find_lines(cal, yc, burst, heat)
    result = {"ghana": {}, "problems": {}, "not_a_crop": {}}
    for crop in CROPS:
        rows = np.array([NAMES[k].startswith(crop) for k in yt])
        result["ghana"][crop] = report(test[rows], yt[rows], crop, heat, lines)
        level, top = decide(test[rows], crop, heat, lines)
        for k, name in enumerate(NAMES):
            if name.startswith(crop):
                m, s = (top == k) & np.isin(level, ["likely", "no_problem"]), yt[rows] == k
                result["problems"][name] = {"named": int(m.sum()), "named_right": int((m & s).sum()), "photos": int(s.sum())}
    # Uganda: a country it learned from. India: a country it never saw, the closest we have to
    # "what happens on the first day in Liberia".
    other = {}
    for name in ("ug_test", "india"):
        x, y = sets[name]
        other[name] = scores(small, x), np.array([NAMES.index(b) for _, b, _ in y])
        result[{"ug_test": "uganda_cassava", "india": "india_cassava"}[name]] = report(*other[name], "cassava", heat, lines)
    strangers = {"cashew leaves": scores(small, cx, use["cashew_test"]), "bean leaves": scores(small, bx), "objects": scores(small, nx, use["thing_test"])}
    for name, raw in strangers.items():
        for crop in CROPS:
            level, _ = decide(raw, crop, heat, lines)
            result["not_a_crop"][f"{name} as {crop}"] = {"photos": len(raw), "wrongly_answered": int(np.isin(level, ["likely", "no_problem"]).sum())}
    off = [c for c, r in result["ghana"].items() if lowest(r["named_right"], max(1, r["named"])) < MIN_TEST]
    print("photo check off for:", off)
    for a, b in result.items():
        print(a, json.dumps(b, indent=1))

    data = small.read_bytes()
    (OUT / "model.json").write_text(json.dumps({
        "version": hashlib.sha256(data).hexdigest()[:10], "bytes": len(data), "names": NAMES, "heat": round(float(heat), 2),
        "minCrop": MIN_CROP, "lines": lines, "off": off, "photo": {"dark": 50, "bright": 210, "blurry": 12}, "tests": result}, indent=1) + "\n")
    np.savez(Path(work) / "scores.npz", cal=cal, yc=yc, test=test, yt=yt, ug=other["ug_test"][0], uy=other["ug_test"][1], india=other["india"][0], iy=other["india"][1], heat=heat)


if __name__ == "__main__":
    main(sys.argv[1])
