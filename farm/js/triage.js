/* ==================================================================
   WHEN TO SPEAK AND WHEN TO SAY "I AM NOT SURE"
   ------------------------------------------------------------------
   No screen code here, so every rule can be tested on its own
   (tests/farm.test.js). training/evaluate.py measures these same rules.

   The app looks at each photo three ways (normal, mirrored, closer).
   It only names a problem when:
     1. the photo is clear enough,
     2. it looks like the crop the farmer picked,
     3. all three looks agree, and
     4. the score passes the line measured for that problem.
   A problem that never earned a line can only ever be a "maybe".
   ================================================================== */
(function () {
  function softmax(row, heat) {
    const top = Math.max(...row), e = row.map((v) => Math.exp((v - top) / heat));
    const sum = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / sum);
  }

  // Light and sharpness of a 224 x 224 picture (RGBA bytes).
  function quality(rgba, size) {
    const g = new Float32Array(size * size);
    let light = 0;
    for (let i = 0; i < g.length; i++) {
      g[i] = .299 * rgba[i * 4] + .587 * rgba[i * 4 + 1] + .114 * rgba[i * 4 + 2];
      light += g[i];
    }
    let sum = 0, square = 0, n = 0;
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
      const i = y * size + x, v = g[i - 1] + g[i + 1] + g[i - size] + g[i + size] - 4 * g[i];
      sum += v; square += v * v; n++;
    }
    return { light: light / g.length, sharp: square / n - (sum / n) ** 2 };
  }

  function photoProblem(q, limits) {
    if (q.light < limits.dark) return "dark";
    if (q.light > limits.bright) return "bright";
    if (q.sharp < limits.blurry) return "blurry";
    return null;
  }

  /* looks: one row of raw scores per look. Returns { level, guesses, score }
     level: "likely" | "no_problem" | "unsure" | "wrong_subject" */
  function decide(looks, crop, model) {
    const views = looks.map((r) => softmax(Array.from(r), model.heat));
    const p = model.names.map((_, k) => views.reduce((a, v) => a + v[k], 0) / views.length);
    const mine = model.names.map((n, k) => (n.startsWith(crop + ".") ? k : -1)).filter((k) => k >= 0);
    const inCrop = mine.reduce((a, k) => a + p[k], 0);
    if (!(inCrop >= model.minCrop)) return { level: "wrong_subject", guesses: [], score: inCrop || 0 };
    const order = [...mine].sort((a, b) => p[b] - p[a]);
    const agree = views.every((v) => mine.every((k) => v[k] <= v[order[0]]));
    const name = model.names[order[0]], line = model.lines[name];
    const guesses = order.slice(0, 2).filter((k, i) => i === 0 || p[k] >= .1).map((k) => ({ name: model.names[k], score: p[k] }));
    if (agree && typeof line === "number" && p[order[0]] >= line) {
      return { level: name.endsWith(".healthy") ? "no_problem" : "likely", guesses: guesses.slice(0, 1), score: p[order[0]] };
    }
    return { level: "unsure", guesses, score: p[order[0]] };
  }

  // The farmer's own eyes beat the model: one NO to a sign that should be there is enough.
  function afterChecks(result, answers) {
    if (result.level !== "likely" || !answers.includes("no")) return result;
    return { ...result, level: "unsure", because: "signs" };
  }

  // Lowest and highest believable success rate (Wilson, 95%).
  function range(good, n) {
    if (!n) return [0, 1];
    const z = 1.96, r = good / n, d = 1 + z * z / n;
    const mid = r + z * z / (2 * n), w = z * Math.sqrt(r * (1 - r) / n + z * z / (4 * n * n));
    return [Math.max(0, (mid - w) / d), Math.min(1, (mid + w) / d)];
  }

  /* Field test score for one crop. rows: { crop, farm, truth, level, guess }.
     truth is what the expert found: a problem id, "crop.healthy", or "crop.something_else".
     farm/training/validate.py uses the same rules for the official result. */
  // Only answers from a plant disease expert or a laboratory count, and only from Liberia.
  // Studies found extension officers often name cassava diseases wrongly, so their answers are practice.
  const counts = (r) => ["expert", "two_experts", "lab"].includes(r.method) && r.county !== "Outside Liberia";
  function score(rows, crop, rules) {
    const seen = {}, kept = rows.filter((r) => {
      if (r.crop !== crop || !counts(r)) return false;
      const key = r.farm + "|" + r.truth; // many photos of one sick field are not many tests
      seen[key] = (seen[key] || 0) + 1;
      return seen[key] <= rules.maxPerFarm;
    });
    const told = kept.filter((r) => r.level === "likely");
    const right = told.filter((r) => r.guess === r.truth).length;
    const sick = kept.filter((r) => r.truth !== crop + ".healthy");
    const missed = sick.filter((r) => r.level === "no_problem").length;
    const per = {};
    for (const r of kept) per[r.truth] = (per[r.truth] || 0) + 1;
    const problems = Object.keys(per).filter((t) => per[t] >= rules.minPerProblem && !t.endsWith(".something_else"));
    const farms = new Set(kept.map((r) => r.farm)).size;
    const [low, high] = range(right, told.length), missHigh = range(missed, sick.length)[1];
    const enough = kept.length >= rules.minPhotos && farms >= rules.minFarms && told.length >= rules.minTold
      && problems.some((t) => !t.endsWith(".healthy"));
    let status = "not_tested";
    if (told.length >= rules.minTold && high < rules.minRight) status = "failed";
    else if (enough) status = low >= rules.minRight && missHigh <= rules.maxMissed ? "passed" : "failed";
    return { status, photos: kept.length, farms, told: told.length, right, sick: sick.length, missed, low, high, missHigh, per, problems };
  }

  window.FarmTriage = { softmax, quality, photoProblem, decide, afterChecks, range, score };
})();
