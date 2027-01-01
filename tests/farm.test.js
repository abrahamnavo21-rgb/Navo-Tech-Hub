// Checks Navo Farm (farm/): the "am I sure?" rules, the guide, the field test result,
// and the real model in a hidden browser, with and without internet.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const FARM = path.join(__dirname, "../farm"), PHOTOS = path.join(__dirname, "farm-photos");
const json = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
globalThis.window = globalThis;
require("../farm/js/guide.js");
require("../farm/js/triage.js");
const T = globalThis.FarmTriage, G = globalThis.FARM_GUIDE;
const MODEL = json(path.join(FARM, "model/model.json")), TRUST = json(path.join(FARM, "model/validation.json"));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
let browser, server, URL, trust = null;
before(async () => {
  server = http.createServer((q, r) => {
    const name = q.url.split("?")[0].replace(/\/$/, "/index.html"), file = path.join(FARM, name);
    if (trust && name.endsWith("validation.json")) return r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(trust));
    if (!fs.existsSync(file)) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  URL = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); });

async function open(hash = "", options = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 700 }, ...options });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL + hash);
  await page.waitForSelector("main h1");
  return { page, context, errors };
}
async function examine(page, crop, file) {
  await page.goto(URL + "#/check/" + crop);
  await page.waitForSelector("input[type=file]", { state: "attached" });
  await page.locator("input[type=file]").first().setInputFiles(file);
  await page.waitForSelector(".answer", { timeout: 60000 });
  return page.getAttribute(".answer", "data-level");
}

// ---------- the rules ----------
const TOY = { names: ["cassava.mosaic", "cassava.green_mite", "cassava.healthy", "maize.healthy", "other"], heat: 1, minCrop: .6, lines: { "cassava.mosaic": .8, "cassava.green_mite": null, "cassava.healthy": .8, "maize.healthy": .8 } };
const sure = (k, by = 9) => TOY.names.map((_, i) => (i === k ? by : 0));
const level = (...looks) => T.decide(looks, "cassava", TOY).level;

test("it names a problem only when every rule is met", () => {
  assert.strictEqual(level(sure(0), sure(0), sure(0)), "likely");
  assert.strictEqual(level(sure(0), sure(0), sure(1, 1)), "unsure", "the looks disagree");
  assert.strictEqual(level(sure(0, 2), sure(0, 2), sure(0, 2)), "unsure", "low score");
  assert.strictEqual(level(sure(1), sure(1), sure(1)), "unsure", "a problem that never earned a line");
  assert.strictEqual(level(sure(2), sure(2), sure(2)), "no_problem");
  assert.strictEqual(level(sure(3), sure(3), sure(3)), "wrong_subject", "another crop");
  assert.strictEqual(level(sure(4), sure(4), sure(4)), "wrong_subject", "not a crop");
  assert.strictEqual(level([NaN, NaN, NaN, NaN, NaN]), "wrong_subject", "broken numbers never become an answer");
});

test("one NO from the farmer is enough to stop a diagnosis", () => {
  const r = { level: "likely", guesses: [{ name: "cassava.mosaic" }] };
  assert.strictEqual(T.afterChecks(r, ["yes", "no"]).level, "unsure");
  assert.strictEqual(T.afterChecks(r, ["yes", "unknown"]).level, "likely");
});

test("dark, bright and blurry photos are refused", () => {
  const make = (f) => { const d = new Uint8ClampedArray(224 * 224 * 4); for (let i = 0; i < d.length; i++) d[i] = f(i >> 2); return T.photoProblem(T.quality(d, 224), MODEL.photo); };
  assert.strictEqual(make(() => 5), "dark");
  assert.strictEqual(make(() => 250), "bright");
  assert.strictEqual(make((i) => 90 + (i % 224) / 4), "blurry");
  assert.strictEqual(make((i) => ((i >> 3) % 2 ? 60 : 160)), null);
});

// ---------- the field test ----------
function field({ farms = 12, each = 15, right = .97, missed = 0 } = {}) {
  const rows = [], kinds = ["cassava.mosaic", "cassava.brown_spot", "cassava.healthy"];
  for (let f = 0; f < farms; f++) for (let i = 0; i < each; i++) {
    const truth = kinds[i % 3], n = rows.length, ok = (n * 37 % 100) / 100 < right, well = truth === "cassava.healthy";
    const miss = !well && (n * 53 % 100) / 100 < missed;
    rows.push({ id: "r" + n, at: n, model: MODEL.version, expert: "A", farm: "Bong/" + f, county: "Bong", method: "expert", crop: "cassava", truth,
      level: well || miss ? "no_problem" : "likely", guess: well || miss ? "cassava.healthy" : ok ? truth : "cassava.green_mite" });
  }
  return rows;
}
test("a crop passes only with enough farms, photos and right answers", () => {
  const s = (o) => T.score(field(o), "cassava", TRUST.rules).status;
  assert.strictEqual(T.score([], "cassava", TRUST.rules).status, "not_tested");
  assert.strictEqual(s(), "passed");
  assert.strictEqual(s({ farms: 5, each: 60 }), "not_tested", "too few farms, however many photos");
  assert.strictEqual(s({ right: .5 }), "failed");
  assert.strictEqual(s({ missed: .3 }), "failed", "sick plants called healthy");
  const change = (c) => T.score(field().map((r) => ({ ...r, ...c })), "cassava", TRUST.rules).photos;
  assert.strictEqual(change({ method: "officer" }), 0, "practice answers do not count");
  assert.strictEqual(change({ county: "Outside Liberia" }), 0);
  assert.ok(change({ method: "lab" }) > 0);
});

test("the official tool gives the same result as the phone", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "farm-"));
  for (const o of [{}, { farms: 5, each: 60 }, { right: .5 }, { missed: .3 }, { farms: 14, each: 21, right: .9, missed: .04 }]) {
    const rows = field(o).map((r, i) => (i % 9 ? r : { ...r, method: "officer" }));
    fs.writeFileSync(path.join(dir, "rows.json"), JSON.stringify(rows));
    const code = `import sys,json;sys.dont_write_bytecode=True;sys.path.insert(0,${JSON.stringify(path.join(FARM, "training"))});import validate as v;print(json.dumps(v.score(json.load(open(sys.argv[1])),'cassava',json.loads(sys.argv[2]))))`;
    const py = JSON.parse(execFileSync("python3", ["-c", code, path.join(dir, "rows.json"), JSON.stringify(TRUST.rules)]));
    const js = T.score(rows, "cassava", TRUST.rules);
    for (const k of ["status", "photos", "farms", "told", "right", "sick", "missed"]) assert.strictEqual(js[k], py[k], k);
    assert.ok(Math.abs(js.low - py.low) < .001);
  }
  fs.rmSync(dir, { recursive: true });
});

// ---------- the guide ----------
test("every problem the model can name has a page with signs to check", () => {
  for (const n of MODEL.names) {
    if (n === "other" || /\.(healthy|something_else)$/.test(n)) continue;
    const t = G.topics.find((x) => x.id === n);
    assert.ok(t && t.look.length && t.act.length && t.never.length && t.checks.length, n);
  }
  for (const t of G.topics) for (const s of t.src) assert.ok(G.SRC[s], t.id + " source");
});

test("the guide never names a chemical or a dose", () => {
  const text = JSON.stringify(G);
  assert.doesNotMatch(text, /mancozeb|chlorothalonil|copper|carbofuran|cypermethrin|lambda|emamectin|glyphosate|paraquat|neem/i);
  assert.doesNotMatch(text, /\d+\s?(ml|millilit|lit(er|re)|grams?|kg|g\/)/i);
});

// ---------- files ----------
test("the model matches its description, and phones will notice a change", () => {
  const data = fs.readFileSync(path.join(FARM, "model/leaf.onnx"));
  assert.strictEqual(require("node:crypto").createHash("sha256").update(data).digest("hex").slice(0, 10), MODEL.version);
  const stamp = require("../farm/training/stamp.js");
  assert.strictEqual(stamp.stamped(), stamp.version(), "run: npm run stamp-farm");
});

test("a crop that did badly on unseen photos has no photo check", async () => {
  for (const [crop, r] of Object.entries(MODEL.tests.ghana)) {
    assert.strictEqual(T.range(r.named_right, r.named)[0] < .8, MODEL.off.includes(crop), crop);
  }
  const maize = await open("#/check/maize");
  assert.match(await maize.page.textContent(".warn"), /not able to recognise fall armyworm/);
  await maize.page.close();
  const { page } = await open("#/check/" + MODEL.off[0]);
  assert.strictEqual(await page.locator("input[type=file]").count(), 0);
  await page.goto(URL + "#/guide/" + MODEL.off[0]);
  await page.waitForSelector("text=No photo check");
  await page.close();
});

test("nothing claims to be tested in Liberia without the numbers", () => {
  for (const c of Object.values(TRUST.crops)) if (c.status === "passed") {
    assert.strictEqual(c.model, MODEL.version);
    assert.ok(c.photos >= TRUST.rules.minPhotos && c.farms >= TRUST.rules.minFarms && c.low >= TRUST.rules.minRight);
  }
});

// ---------- the real thing ----------
test("the phone gives the same scores as the training computer", async () => {
  const { page, errors } = await open();
  for (const p of json(path.join(PHOTOS, "expected.json"))) {
    const src = "data:image/jpeg;base64," + fs.readFileSync(path.join(PHOTOS, p.file)).toString("base64");
    const r = await page.evaluate(async ([src, crop]) => {
      const info = await (await fetch("model/model.json")).json(), img = new Image();
      img.src = src; await img.decode();
      return FarmTriage.decide((await FarmVision.look(img, info)).looks, crop, info);
    }, [src, p.crop]);
    assert.strictEqual(r.level, p.level, p.file);
    if (p.guess) assert.strictEqual(r.guesses[0].name, p.guess, p.file);
    if (p.guess) assert.ok(Math.abs(r.score - p.score) < .12, `${p.file}: ${r.score} and ${p.score}`);
  }
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("a diagnosis warns, asks about signs first, and steps back on a NO", async () => {
  const p = json(path.join(PHOTOS, "expected.json")).find((x) => x.level === "likely");
  const { page, errors } = await open();
  assert.strictEqual(await examine(page, p.crop, path.join(PHOTOS, p.file)), "possible");
  assert.match(await page.textContent(".answer"), /It may be/, "never \"this looks like\" before the field test is passed");
  assert.match(await page.textContent("main"), /Not tested in Liberia yet/);
  assert.strictEqual(await page.locator(".advice").count(), 0, "no advice before the farmer looks");
  const boxes = page.locator("fieldset");
  for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).getByText("Yes", { exact: true }).click();
  assert.strictEqual(await page.locator(".advice").count(), 1);
  await boxes.first().getByText("No", { exact: true }).click();
  assert.strictEqual(await page.getAttribute(".answer", "data-level"), "unsure");
  assert.strictEqual(await page.locator(".advice").count(), 0);
  await page.goto(URL + "#/records");
  await page.waitForSelector(".list a");
  assert.match(await page.textContent(".list"), /Not sure/);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("once it is saved, everything works with the internet off", async () => {
  const { page, context } = await open();
  await page.waitForFunction(() => document.getElementById("offline").textContent.includes("Works without"), null, { timeout: 60000 });
  server.closeAllConnections();
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("main h1");
  const p = json(path.join(PHOTOS, "expected.json"))[0];
  assert.strictEqual(await examine(page, p.crop, path.join(PHOTOS, p.file)), p.level === "likely" ? "possible" : p.level);
  await page.goto(URL + "#/topic/rice.blast");
  await page.waitForSelector(".never");
  await context.close();
});

test("the guide search finds pages and admits when it has nothing", async () => {
  const { page } = await open("#/guide");
  await page.fill("input[type=search]", "worm in my corn");
  assert.match(await page.textContent(".list"), /armyworm/);
  await page.fill("input[type=search]", "goat fever");
  assert.match(await page.textContent("main"), /I do not have an answer/);
  await page.close();
});

test("an expert's answer is kept before the app shows its own, and a failed crop is switched off", async () => {
  const p = json(path.join(PHOTOS, "expected.json")).find((x) => x.crop === "cassava");
  const { page } = await open("#/trial");
  await page.locator("input[type=file]").first().setInputFiles(path.join(PHOTOS, p.file));
  assert.match(await page.textContent("main"), /No photos yet/, "nothing is saved until the form is filled");
  await page.getByLabel("Name of the person").fill("Test Expert");
  await page.getByLabel("Farm code").fill("F1");
  await page.getByLabel("County").selectOption("Bong");
  await page.getByLabel("How do you know").selectOption("expert");
  await page.getByLabel(/^Crop/).selectOption("cassava");
  await page.getByLabel("What does this plant").selectOption("cassava.mosaic");
  await page.locator("input[type=file]").first().setInputFiles(path.join(PHOTOS, p.file));
  await page.waitForSelector("text=The app said", { timeout: 60000 }).catch(() => page.waitForSelector("text=The app asked", { timeout: 1000 }));
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("text=Save the test file")]);
  const rows = json(await download.path()).rows;
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].truth, "cassava.mosaic");
  assert.strictEqual(rows[0].farm, "Bong/f1");
  await page.close();

  trust = structuredClone(TRUST);
  trust.crops.maize = { status: "failed", model: MODEL.version };
  const off = await open("#/check/maize");
  assert.match(await off.page.textContent("main"), /Photo check is off/);
  assert.strictEqual(await off.page.locator("input[type=file]").count(), 0);
  trust = null;
  await off.page.close();
});

test("no sideways scrolling on a small phone, on any screen", async () => {
  const { page, errors } = await open("", { viewport: { width: 320, height: 568 } });
  for (const s of ["", "check", "check/cassava", "guide", "guide/maize", "topic/cassava.mosaic", "records", "officer", "trust", "trial"]) {
    await page.goto(URL + "#/" + s);
    await page.waitForTimeout(80);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s);
  }
  assert.deepStrictEqual(errors, []);
  await page.close();
});
