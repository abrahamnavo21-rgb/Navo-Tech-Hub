"""Pick a few unseen photos and write down what the app should say about them.
tests/farm.test.js checks that the phone agrees.    python examples.py WORK_FOLDER"""
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image

from data import NAMES, load
from evaluate import OUT, decide, look_up, scores

work, out = Path(sys.argv[1]), Path(__file__).parents[2] / "tests" / "farm-photos"
info, sets = json.loads((OUT / "model.json").read_text()), load(work)
use, x = np.load(work / "split.npz"), sets["ccmt"][0]
label, want, rows = use["label"], [], []
out.mkdir(exist_ok=True)
for old in out.glob("*.jpg"):
    old.unlink()
rng = np.random.default_rng(5)
pool = rng.permutation(use["test"])[:500]
for crop in [c for c in ("cassava", "maize", "tomato") if c not in info["off"]]:
    mine = np.array([i for i in pool if NAMES[label[i]].startswith(crop)])
    level, top = decide(scores(OUT / "leaf.onnx", x, mine), crop, info["heat"], info["lines"])
    for kind in ("likely", "unsure", "no_problem"):
        rows += [(crop, x[mine[k]]) for k in np.flatnonzero(level == kind)[:1]]
rows += [("cassava", sets["nette"][0][use["thing_test"][0]]), ("maize", x[use["cashew_test"][0]])]
for n, (crop, image) in enumerate(rows):
    name = f"{n}-{crop}.jpg"
    Image.fromarray(image).save(out / name, quality=90)
    image = np.asarray(Image.open(out / name))[None]  # score the saved copy, as the phone will
    raw = scores(OUT / "leaf.onnx", image)
    level, top = decide(raw, crop, info["heat"], info["lines"])
    ok, _, score, _ = look_up(raw, crop, info["heat"])
    answered = bool(ok[0])
    want.append({"file": name, "crop": crop, "level": str(level[0]), "guess": NAMES[top[0]] if answered else None, "score": round(float(score[0]), 3) if answered else None})
(out / "expected.json").write_text(json.dumps(want, indent=1) + "\n")
print(json.dumps(want, indent=1))
