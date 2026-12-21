// Checks the 3D engine (engine/): the movement sums, and the page in a real hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

globalThis.window = globalThis;
require("../engine/js/model.js");
const M = globalThis.EngineModel;
const URL = pathToFileURL(path.join(__dirname, "../engine/index.html")).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce", ...options });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForFunction(() => document.querySelector("#labels button").style.transform);
  return { page, errors };
}

test("each step always has exactly one cylinder, firing 1-3-4-2", () => {
  for (let d = 0; d < 720; d++) {
    assert.deepStrictEqual([0, 1, 2, 3].map((i) => M.step(d, i)).sort(), [0, 1, 2, 3]);
  }
  assert.deepStrictEqual([10, 190, 370, 550].map((d) => [0, 1, 2, 3].findIndex((i) => M.step(d, i) === 2) + 1), [1, 3, 4, 2]);
});

test("valves open on the right step and never touch a piston", () => {
  for (let i = 0; i < 4; i++) for (let l = 0; l < 720; l++) {
    const d = l + M.FIRE[i], air = M.lift(d, i, true), smoke = M.lift(d, i, false);
    if (l > 20 && l < 160) assert.strictEqual(air + smoke, 0, "shut during the bang");
    if (l > 560 && l < 700) assert.strictEqual(air + smoke, 0, "shut during the squeeze");
    // Lowest edge of the tilted valve, against the top of the piston.
    const t = 22 * Math.PI / 180;
    const edge = 2.74 - Math.max(air, smoke) * Math.cos(t) - 0.18 * Math.sin(t);
    assert.ok(edge > M.pinHeight(l) + 0.35, `gap at ${l}`);
  }
  assert.ok(M.lift(450, 0, true) > 0.14 && M.lift(270, 0, false) > 0.14);
});

test("every label opens its own explanation", async () => {
  const { page, errors } = await open();
  const names = new Set();
  const labels = page.locator("#labels button");
  assert.strictEqual(await labels.count(), 17);
  for (let i = 0; i < 17; i++) { await labels.nth(i).click(); names.add(await page.textContent("#part-name")); }
  assert.strictEqual(names.size, 17);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("tapping the model picks a part, dragging turns it", async () => {
  const { page } = await open();
  await page.click("#names");
  await page.click("[data-look=side]");
  await page.click("#zoom-in");
  await page.waitForTimeout(300);
  const box = await page.locator("#view").boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  const seen = new Set();
  for (let dy = -200; dy <= 200; dy += 40) { await page.mouse.click(x + 30, y + dy); seen.add(await page.textContent("#part-name")); }
  assert.ok(seen.size >= 4, [...seen].join());
  const yaw = await page.evaluate(() => engineState.want.yaw), name = await page.textContent("#part-name");
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 120, y, { steps: 5 }); await page.mouse.up();
  assert.ok(Math.abs(await page.evaluate(() => engineState.want.yaw) - yaw) > 0.5);
  assert.strictEqual(await page.textContent("#part-name"), name, "a drag is not a tap");
  await page.close();
});

test("the video page finds its film, and the script covers every part", async () => {
  const fs = require("node:fs"), dir = path.join(__dirname, "../engine/video");
  assert.ok(fs.statSync(path.join(dir, "engine-explained.mp4")).size > 1e6);
  assert.ok(fs.existsSync(path.join(dir, "poster.jpg")));
  require("../engine/js/parts.js");
  const said = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8")).filter((s) => s.part);
  assert.deepStrictEqual(said.map((s) => s.part).sort(), ENGINE_PARTS.map((p) => p.id).sort());
  assert.ok(said.every((s) => s.like && s.tag));
});

test("switches, sliders and steps work", async () => {
  const { page } = await open();
  await page.click("#burst");
  assert.strictEqual(await page.inputValue("#apart"), "100");
  await page.click("#glass");
  assert.strictEqual(await page.inputValue("#clear"), "0");
  await page.click("#steps li:nth-child(3) button");
  assert.match(await page.locator("#steps li:nth-child(3) i").textContent(), /Cylinder 1/);
  assert.strictEqual(await page.inputValue("#apart"), "0");
  await page.click("#play");
  const a = await page.evaluate(() => engineState.deg);
  await page.waitForFunction((d) => engineState.deg !== d, a);
  await page.close();
});

for (const [w, h] of [[360, 640], [390, 844], [740, 360], [1366, 768]]) {
  test(`fits a ${w} by ${h} screen, with no covered labels`, async () => {
    const { page, errors } = await open({ viewport: { width: w, height: h }, hasTouch: w < 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const hidden = await page.evaluate(() => [...document.querySelectorAll("#labels button, .tools button, .nav button")].filter((b) => {
      const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !b.contains(e);
    }).map((b) => b.textContent || b.id));
    assert.deepStrictEqual(hidden, []);
    assert.deepStrictEqual(errors, []);
    await page.close();
  });
}
