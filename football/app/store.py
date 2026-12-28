"""Saves pipeline results as plain arrays (no pickles)."""
import json

import numpy as np

FRAME = ("t", "valid", "ball", "ball_seen", "view", "defends_left")


def save(folder, res):
    folder.mkdir(parents=True, exist_ok=True)
    arrays = {k: np.asarray(res[k]) for k in FRAME}
    for k in res["tracks"]:
        arrays[f"t{k['id']}"], arrays[f"xy{k['id']}"], arrays[f"box{k['id']}"] = (
            np.float32(k["t"]), np.float32(k["xy"]), np.float32(k["box"]))
    np.savez_compressed(folder / "result.npz", **arrays)
    meta = dict(info=res["info"], L=res["L"], W=res["W"], dt=res["dt"], calibration=res["calibration"],
                tracks=[dict(id=k["id"], team=k["team"], role=k["role"]) for k in res["tracks"]])
    (folder / "result.json").write_text(json.dumps(meta))
    (folder / "crops").mkdir(exist_ok=True)
    for i, jpg in res["crops"].items():
        (folder / "crops" / f"{int(i)}.jpg").write_bytes(jpg)


def load(folder):
    res = json.loads((folder / "result.json").read_text())
    with np.load(folder / "result.npz", allow_pickle=False) as z:
        res.update({k: z[k] for k in FRAME})
        for k in res["tracks"]:
            k["t"], k["xy"], k["box"] = z[f"t{k['id']}"], z[f"xy{k['id']}"], z[f"box{k['id']}"]
    return res
