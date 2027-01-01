"""Train the leaf model on an ordinary laptop (about 30 minutes, no graphics card).

    python train.py WORK_FOLDER [epochs]
"""
import json, sys, time
from pathlib import Path

import numpy as np
import timm
import torch
import torch.nn.functional as F

from data import CLASSES, NAMES, load, split

BACKBONE = "mobilenetv4_conv_small.e2400_r224_in1k"
MEAN = torch.tensor([.485, .456, .406]).view(1, 3, 1, 1)
STD = torch.tensor([.229, .224, .225]).view(1, 3, 1, 1)


def tensor(images):
    return torch.from_numpy(np.ascontiguousarray(images)).permute(0, 3, 1, 2).float() / 255


def plain(images):
    return (tensor(images)[:, :, 16:240, 16:240] - MEAN) / STD


def augment(images):
    """Imitate other phones, light and distances: turn, zoom, recolour, blur, hide a patch."""
    x = tensor(images)
    n = len(x)
    angle, zoom = torch.rand(n) * 6.283, torch.empty(n).uniform_(.45, 1.0)
    flip = (torch.rand(n) < .5).float() * 2 - 1
    c, s = torch.cos(angle) * zoom, torch.sin(angle) * zoom
    move = (torch.rand(n, 2) * 2 - 1) * (1 - zoom)[:, None]
    grid = F.affine_grid(torch.stack([torch.stack([c * flip, -s, move[:, 0]], 1),
                                      torch.stack([s * flip, c, move[:, 1]], 1)], 1), (n, 3, 224, 224), align_corners=False)
    x = F.grid_sample(x, grid, padding_mode="reflection", align_corners=False)
    u = lambda lo, hi, k=1: torch.empty(n, k, 1, 1).uniform_(lo, hi)
    x = x ** u(.6, 1.6) * u(.65, 1.35) * u(.85, 1.15, 3)
    x = (x - x.mean((2, 3), keepdim=True)) * u(.65, 1.4) + x.mean((2, 3), keepdim=True)
    grey = x.mean(1, keepdim=True)
    x = ((x - grey) * u(.6, 1.4) + grey).clamp(0, 1)
    soft = torch.rand(n) < .25
    if soft.any():
        x[soft] = F.avg_pool2d(x[soft], 5, 1, 2)
    for i in torch.nonzero(torch.rand(n) < .3)[:, 0]:
        a, b = np.random.randint(0, 150, 2)
        x[i, :, a:a + 74, b:b + 74] = torch.rand(3, 1, 1)
    return (x - MEAN) / STD


def embed(model, images, rows):
    out = []
    with torch.inference_mode():
        for k in range(0, len(rows), 128):
            out.append(F.normalize(model.forward_head(model.forward_features(plain(images[rows[k:k + 128]])), pre_logits=True), dim=1))
    return torch.cat(out)


def choose(work, backbone):
    """Training rows and labels, with near-twins removed from the calibration and test sets."""
    sets = load(work)
    (cx, ci), (nx, ni), (ux, ui) = sets["ccmt"], sets["nette"], sets["ug_train"]
    part, rng = split(ci), np.random.default_rng(3)
    label = np.array([NAMES.index(CLASSES[(a, b)]) if (a, b) in CLASSES else -1 for a, b, _ in ci])
    use = {p: np.flatnonzero((label >= 0) & (part == p)) for p in ("train", "cal", "test")}
    ref, dropped = embed(backbone, cx, use["train"]), {}
    for p in ("cal", "test"):
        e = embed(backbone, cx, use[p])
        if p == "test":
            ref = torch.cat([ref, embed(backbone, cx, use["cal"])])
        twin = torch.cat([(e[k:k + 512] @ ref.T).max(1).values for k in range(0, len(e), 512)]).numpy() > .93
        dropped[p] = int(twin.sum())
        use[p] = use[p][~twin]
    cashew = lambda p, n: rng.permutation(np.flatnonzero((label < 0) & (part == p)))[:n]
    thing = np.array([int(b) for _, b, _ in ni])
    use["cashew_train"], use["cashew_cal"], use["cashew_test"] = cashew("train", 1200), cashew("cal", 300), cashew("test", 300)
    seen = rng.permutation(np.flatnonzero(thing < 5))
    use["thing_train"], use["thing_cal"] = seen[:900], seen[900:1100]
    use["thing_test"] = rng.permutation(np.flatnonzero(thing >= 5))[:500]  # kinds of object never seen in training
    # Uganda training photos, minus any near-twin of a Uganda test photo.
    far = embed(backbone, sets["ug_test"][0], np.arange(len(sets["ug_test"][0])))
    use["uganda_train"] = np.flatnonzero((embed(backbone, ux, np.arange(len(ux))) @ far.T).max(1).values.numpy() <= .93)
    print("removed near-twins:", dropped, {k: len(v) for k, v in use.items()}, flush=True)
    np.savez(Path(work) / "split.npz", label=label, **use)
    return (cx, nx, ux), [NAMES.index(b) for _, b, _ in ui], label, use


def main(work, epochs=9, batch=64, lr=1.2e-3):
    torch.manual_seed(0), np.random.seed(0)
    other = NAMES.index("other")
    photos, uganda, label, use = choose(work, timm.create_model(BACKBONE, pretrained=True, num_classes=0).eval())
    rows = ([(0, i, label[i]) for i in use["train"]] + [(0, i, other) for i in use["cashew_train"]]
            + [(1, i, other) for i in use["thing_train"]] + [(2, i, uganda[i]) for i in use["uganda_train"]])
    count = np.bincount([r[2] for r in rows], minlength=len(NAMES))
    weight = np.array([count[r[2]] ** -.6 for r in rows])
    weight /= weight.sum()
    model = timm.create_model(BACKBONE, pretrained=True, num_classes=len(NAMES), drop_rate=.2, drop_path_rate=.05)
    head = [p for n, p in model.named_parameters() if n.startswith("classifier")]
    body = [p for n, p in model.named_parameters() if not n.startswith("classifier")]
    opt = torch.optim.AdamW([{"params": body, "lr": lr}, {"params": head, "lr": lr * 4}], weight_decay=.03)
    steps = len(rows) // batch * epochs
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, [lr, lr * 4], total_steps=steps, pct_start=.12)
    ema = timm.utils.ModelEmaV2(model, decay=.995)
    start, seen = time.time(), 0.
    for step in range(steps):
        pick = [rows[i] for i in np.random.choice(len(rows), batch, p=weight)]
        x = augment(np.stack([photos[s][i] for s, i, _ in pick]))
        y = torch.tensor([int(t) for _, _, t in pick])
        loss = F.cross_entropy(model.train()(x), y, label_smoothing=.05)
        opt.zero_grad(), loss.backward(), opt.step(), plan.step(), ema.update(model)
        seen = .98 * seen + .02 * loss.item()
        if step % 50 == 49:
            print(f"step {step + 1}/{steps} loss {seen:.3f} {time.time() - start:.0f}s", flush=True)
        if step % 250 == 249 or step == steps - 1:
            cal, good, cx = use["cal"], 0, photos[0]
            with torch.inference_mode():
                for k in range(0, len(cal), 128):
                    good += (ema.module.eval()(plain(cx[cal[k:k + 128]])).argmax(1).numpy() == label[cal[k:k + 128]]).sum()
            print(f"  calibration accuracy {good / len(cal):.3f}", flush=True)
            torch.save(ema.module.state_dict(), Path(work) / "model.pt")


if __name__ == "__main__":
    main(sys.argv[1], *(int(a) for a in sys.argv[2:3]))
