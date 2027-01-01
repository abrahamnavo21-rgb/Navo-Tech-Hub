"""Join field test files from extension officers and decide which crops pass.

    python validate.py test1.json test2.json ...            show the result
    python validate.py --publish test1.json test2.json ...  also write ../model/validation.json

Uses only Python itself. The rules live in validation.json and match score() in js/triage.js.
Do not loosen the rules after seeing the results: that is how an app ends up lying to farmers.
"""
import json, math, sys
from collections import Counter
from datetime import date
from pathlib import Path

MODEL = Path(__file__).parent.parent / "model"


def believable(good, n):
    """Lowest and highest believable success rate (Wilson, 95%)."""
    if not n:
        return 0., 1.
    z, r = 1.96, good / n
    d, mid = 1 + z * z / n, r + z * z / (2 * n)
    w = z * math.sqrt(r * (1 - r) / n + z * z / (4 * n * n))
    return max(0., (mid - w) / d), min(1., (mid + w) / d)


def counts(r):
    """Only answers from a plant disease expert or a laboratory count, and only from Liberia."""
    return r.get("method") in ("expert", "two_experts", "lab") and r["county"] != "Outside Liberia"


def score(rows, crop, rules):
    seen, kept = Counter(), []
    for r in rows:
        if r["crop"] == crop and counts(r):
            seen[r["farm"], r["truth"]] += 1
            if seen[r["farm"], r["truth"]] <= rules["maxPerFarm"]:
                kept.append(r)
    told = [r for r in kept if r["level"] == "likely"]
    right = sum(r["guess"] == r["truth"] for r in told)
    sick = [r for r in kept if r["truth"] != f"{crop}.healthy"]
    missed = sum(r["level"] == "no_problem" for r in sick)
    per = Counter(r["truth"] for r in kept)
    problems = [t for t, n in per.items() if n >= rules["minPerProblem"] and not t.endswith(".something_else")]
    farms = len({r["farm"] for r in kept})
    low, high = believable(right, len(told))
    miss_high = believable(missed, len(sick))[1]
    enough = (len(kept) >= rules["minPhotos"] and farms >= rules["minFarms"] and len(told) >= rules["minTold"]
              and any(not t.endswith(".healthy") for t in problems))
    status = "not_tested"
    if len(told) >= rules["minTold"] and high < rules["minRight"]:
        status = "failed"
    elif enough:
        status = "passed" if low >= rules["minRight"] and miss_high <= rules["maxMissed"] else "failed"
    return {"status": status, "photos": len(kept), "farms": farms, "told": len(told), "right": right, "sick": len(sick),
            "missed": missed, "low": round(low, 3), "missHigh": round(miss_high, 3), "problems": sorted(problems)}


def read(files, region, version):
    rows = {}
    for f in files:
        data = json.loads(Path(f).read_text())
        if data.get("kind") != "field-test" or data.get("region") != region:
            sys.exit(f"{f} is not a field test file for {region}")
        for r in data["rows"]:
            if r["model"] != version:
                print(f"{f}: skipped a photo tested with another model ({r['model']})")
            elif not counts(r):
                print(f"{f}: skipped a practice photo (not {region}, or not checked by an expert or laboratory)")
            else:
                rows[r["id"]] = r  # the same photo sent twice counts once
    return sorted(rows.values(), key=lambda r: r["at"])


def main(args):
    publish, files = "--publish" in args, [a for a in args if a != "--publish"]
    if not files:
        sys.exit(__doc__)
    trust = json.loads((MODEL / "validation.json").read_text())
    version = json.loads((MODEL / "model.json").read_text())["version"]
    rows = read(files, trust["region"], version)
    for crop in trust["crops"]:
        s = score(rows, crop, trust["rules"])
        print(f"{crop}: {s['status']}. {s['photos']} photos, {s['farms']} farms. Right {s['right']} of {s['told']} named "
              f"(lowest believable {s['low']:.0%}). Missed {s['missed']} of {s['sick']} sick plants.")
        if s["photos"]:
            trust["crops"][crop] = {**s, "model": version, "on": date.today().isoformat(),
                                    "experts": sorted({r["expert"] for r in rows if r["crop"] == crop})}
    if publish:
        (MODEL / "validation.json").write_text(json.dumps(trust, indent=2) + "\n")
        print("Written. Now run: npm run stamp-farm")


if __name__ == "__main__":
    main(sys.argv[1:])
