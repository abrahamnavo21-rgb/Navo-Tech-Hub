// Checks the 3D building (mansion/): the model, the exported file, and the page in a hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const THREE = require("../engine/vendor/three.min.js");
const { buildMansion } = require("../mansion/js/model.js");

const URL = pathToFileURL(path.join(__dirname, "../mansion/index.html")).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, reducedMotion: "reduce", ...options });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/fonts\.googleapis/, (r) => r.abort());
  await page.goto(URL);
  await page.waitForSelector("#stage[data-ready]");
  return { page, errors };
}

test("the model has sound geometry and comes back together after pulling apart", () => {
  const { group, parts, explode } = buildMansion(THREE);
  group.traverse((o) => {
    if (o.isMesh) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), o.name);
  });
  const home = parts.front.position.toArray();
  explode(1);
  assert.notDeepStrictEqual(parts.front.position.toArray(), home);
  explode(0);
  assert.deepStrictEqual(parts.front.position.toArray(), home);
});

test("the download is a complete GLB file", () => {
  const f = fs.readFileSync(path.join(__dirname, "../mansion/model/executive-mansion.glb"));
  assert.strictEqual(f.toString("latin1", 0, 4), "glTF");
  assert.strictEqual(f.readUInt32LE(8), f.length);
  const size = f.readUInt32LE(12), json = JSON.parse(f.toString("utf8", 20, 20 + size));
  assert.strictEqual(f.readUInt32LE(20 + size), json.buffers[0].byteLength);
});

test("views, switches, slider and parts all work", async () => {
  const { page, errors } = await open();
  for (const v of ["front", "side", "back", "top", "door", "photo"]) await page.click(`[data-view="${v}"]`);
  for (const id of ["screens", "grounds", "evening"]) {
    const was = await page.getAttribute(`#${id}`, "aria-pressed");
    await page.click(`#${id}`);
    assert.notStrictEqual(await page.getAttribute(`#${id}`, "aria-pressed"), was);
  }
  await page.fill("#apart", "60");
  assert.strictEqual(await page.textContent("#apart-out"), "60%");
  for (const b of await page.$$("[data-part]")) {
    await b.click();
    assert.strictEqual(await page.textContent("#part-name"), await b.textContent());
  }
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("tapping the model names the part", async () => {
  const { page } = await open();
  await page.click('[data-view="front"]');
  await page.waitForTimeout(500);
  await page.click("#view", { position: { x: 100, y: 300 } });
  assert.notStrictEqual(await page.textContent("#part-name"), "Parts of the building");
  await page.close();
});

test("fits a phone without sideways scrolling", async () => {
  const { page } = await open({ viewport: { width: 360, height: 740 } });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360));
  await page.close();
});

test("the drawing set draws all six sheets and fits a phone", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/fonts\.googleapis/, (r) => r.abort());
  await page.goto(URL.replace("index.html", "plan.html"));
  assert.strictEqual(await page.locator("figure svg").count(), 6);
  assert.ok(!(await page.innerHTML("main")).match(/NaN|undefined/));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360));
  assert.deepStrictEqual(errors, []);
  await page.close();
});
