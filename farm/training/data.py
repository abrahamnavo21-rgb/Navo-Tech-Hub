"""Turn the downloaded photo sets into 256px arrays and split them fairly.

CCMT photos were taken in bursts: photo 101 and 102 are often the same leaf. A random
split would put one in training and the other in the test, and the score would be a lie.
So whole runs of 40 consecutive photos go to one side, and any test photo that still has
a near-twin in training is thrown away.
"""
import io, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

CCMT_LABELS = ["anthracnose", "bacterial blight", "brown spot", "fall armyworm", "grasshoper", "green mite",
               "gumosis", "healthy", "leaf beetle", "leaf blight", "leaf curl", "leaf miner", "leaf spot",
               "mosaic", "red rust", "septoria leaf spot", "streak virus", "verticulium wilt"]
# "something_else" is a real cassava disease the app has no name for (brown streak, not known in
# West Africa). Teaching it helps the model say "not sure" instead of picking the nearest name.
UGANDA_LABELS = ["cassava.bacterial_blight", "cassava.something_else", "cassava.green_mite", "cassava.mosaic", "cassava.healthy"]
INDIA_LABELS = ["cassava.bacterial_blight", "cassava.mosaic", "cassava.healthy"]
# What the model can say. "other" = not one of the three crops, or not a plant.
CLASSES = {
    ("Cassava", "bacterial blight"): "cassava.bacterial_blight", ("Cassava", "brown spot"): "cassava.brown_spot",
    ("Cassava", "green mite"): "cassava.green_mite", ("Cassava", "mosaic"): "cassava.mosaic",
    ("Cassava", "healthy"): "cassava.healthy",
    ("Maize", "fall armyworm"): "maize.fall_armyworm", ("Maize", "grasshoper"): "maize.grasshopper",
    ("Maize", "leaf beetle"): "maize.beetle", ("Maize", "leaf blight"): "maize.leaf_blight",
    ("Maize", "leaf spot"): "maize.leaf_spot", ("Maize", "streak virus"): "maize.streak_virus",
    ("Maize", "healthy"): "maize.healthy",
    ("Tomato", "leaf blight"): "tomato.leaf_blight", ("Tomato", "leaf curl"): "tomato.leaf_curl",
    ("Tomato", "septoria leaf spot"): "tomato.septoria", ("Tomato", "verticulium wilt"): "tomato.wilt",
    ("Tomato", "healthy"): "tomato.healthy",
}
NAMES = list(dict.fromkeys(CLASSES.values())) + ["cassava.something_else", "other"]
BURST = 40


def shrink(data):
    try:
        img = Image.open(io.BytesIO(data)).convert("RGB")
    except OSError:
        return None  # a few source files are cut short
    w, h = img.size
    s = min(w, h)
    img = img.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    return np.asarray(img.resize((256, 256), Image.BILINEAR, reducing_gap=3))


def cache(out, files, describe):
    images, info, broken = [], [], 0
    for file in files:
        for batch in pq.ParquetFile(file).iter_batches(256):
            rows = batch.to_pylist()
            with ThreadPoolExecutor(4) as pool:
                small = list(pool.map(lambda r: shrink(r["image"]["bytes"]), rows))
            for row, img in zip(rows, small):
                if img is None:
                    broken += 1
                else:
                    images.append(img)
                    info.append(describe(row))
    np.save(out.with_suffix(".npy"), np.stack(images))
    out.with_suffix(".json").write_text(json.dumps(info))
    print(out.name, len(images), "photos,", broken, "unreadable")


def split(info, seed=7):
    """train / cal / test for every CCMT photo, by burst. Cashew is only used for "other"."""
    rng = np.random.default_rng(seed)
    groups = {}
    for i, (crop, label, name) in enumerate(info):
        number = int(re.search(r"\d+", name).group())
        groups.setdefault((crop, label), {}).setdefault(number // BURST, []).append(i)
    part = np.empty(len(info), dtype="<U5")
    for bursts in groups.values():
        keys = list(bursts)
        rng.shuffle(keys)
        n = len(keys)
        held = max(1, round(n * .17))
        for k, key in enumerate(keys):
            part[bursts[key]] = "test" if k < held else "cal" if k < 2 * held else "train"
    return part


def load(work):
    work = Path(work)
    get = lambda n: (np.load(work / f"{n}.npy", mmap_mode="r"), json.loads((work / f"{n}.json").read_text()))
    return {n: get(n) for n in ("ccmt", "ug_train", "ug_test", "india", "beans", "nette")}


if __name__ == "__main__":
    src, work = Path(sys.argv[1]), Path(sys.argv[2])
    work.mkdir(parents=True, exist_ok=True)
    cache(work / "ccmt", sorted((src / "ccmt").glob("*.parquet")),
          lambda r: [r["crop"], CCMT_LABELS[r["label"]], r["image"]["path"]])
    for name, files, labels in (("ug_train", ["ug_train0", "ug_train4"], UGANDA_LABELS), ("ug_test", ["ug_cassava"], UGANDA_LABELS), ("india", ["india"], INDIA_LABELS)):
        cache(work / name, [src / f"{f}.parquet" for f in files], lambda r: ["Cassava", labels[r["label"]], ""])
    cache(work / "beans", [src / "beans_a.parquet", src / "beans_b.parquet"], lambda r: ["Beans", str(r["labels"]), ""])
    cache(work / "nette", [src / "nette.parquet"], lambda r: ["Object", str(r["label"]), ""])
