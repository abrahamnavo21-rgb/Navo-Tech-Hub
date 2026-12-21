// Checks Navo (avatar/) in a real hidden browser: the scene draws,
// it answers questions, reacts, and reads a story aloud.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
let server, browser, url;

before(async () => {
  server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
    if (file.endsWith(path.sep) || file.endsWith("/")) file = path.join(file, "index.html");
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}/avatar/`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); server.close(); });

async function open() {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.evaluate(() => { document.getElementById("mute").checked = true; });
  return { page, errors };
}

test("the isometric scene draws with no errors", async () => {
  const { page, errors } = await open();
  assert.ok((await page.locator("#scene polygon").count()) > 50);
  assert.strictEqual(await page.getAttribute("#scene", "data-mood"), "neutral");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("answers questions with built-in skills and reacts", async () => {
  const { page } = await open();
  await page.fill("#question", "What is (2 + 3) * 4?");
  await page.click("#ask-form button[type=submit]");
  await page.waitForSelector(".msg.bot >> nth=1");
  assert.match(await page.locator(".msg.bot").nth(1).textContent(), /= 20/);

  await page.click(".chip:text('Tell me a joke')");
  await page.waitForSelector(".msg.bot >> nth=2");
  assert.strictEqual(await page.getAttribute("#scene", "data-mood"), "happy");
  assert.ok(await page.locator("#scene.speaking").count());
  await page.close();
});

test("reads a story aloud and answers questions about it", async () => {
  const { page } = await open();
  await page.click("[data-tab=read]");
  await page.selectOption("#samples", "The Lighthouse Robot");
  await page.click("#read");
  await page.waitForSelector("#scene.reading");
  await page.waitForSelector(".page .now");
  assert.match(await page.textContent("#status"), /Reading 1\//);

  await page.click("#pause");
  assert.strictEqual(await page.textContent("#status"), "Paused");
  await page.click("#stop");
  assert.strictEqual(await page.locator("#scene.reading").count(), 0);

  await page.click("[data-tab=talk]");
  await page.fill("#question", "What did the fishermen bring?");
  await page.click("#ask-form button[type=submit]");
  await page.waitForSelector(".msg.bot >> nth=1");
  assert.match(await page.locator(".msg.bot").nth(1).textContent(), /bulb/);
  await page.close();
});

test("records what Navo reads and downloads it as a video", async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(url);
  await page.evaluate(() => {
    document.getElementById("mute").checked = true;
    document.getElementById("rec-sound").checked = false; // no tab-sharing prompt in tests
  });
  await page.click("[data-tab=read]");
  await page.fill("#book", "Navo loves books. It reads them aloud!");
  const download = page.waitForEvent("download", { timeout: 30000 });
  await page.click("#read-rec");
  await page.waitForSelector("#rec.on");
  const file = await download;
  assert.match(file.suggestedFilename(), /^navo-.*\.(mp4|webm)$/);
  const size = fs.statSync(await file.path()).size;
  assert.ok(size > 10000, `video should not be empty (got ${size} bytes)`);
  await page.waitForSelector(".msg a.download", { state: "attached" });
  await page.close();
});

test("the guided tour plays every kind of step", async () => {
  const page = await browser.newPage();
  await page.goto(url);
  await page.evaluate(() => {
    document.getElementById("mute").checked = true;
    // A short version of the tour, one step of each kind.
    window.Tour.steps.splice(0, window.Tour.steps.length,
      { chapter: "Test chapter" },
      { wave: true, say: "Hello!", mood: "happy" },
      { ask: "What is 6 * 7?" },
      { read: "Sefa built a tiny spring. The robin sang." },
      { ask: "How big was the spring?" });
  });
  await page.click("#tour");
  await page.waitForSelector("#tour-card:not([hidden])");
  assert.strictEqual(await page.textContent(".tour-chapter"), "Test chapter");
  await page.waitForSelector("#tour-card", { state: "hidden", timeout: 90000 });
  const answers = await page.locator(".msg.bot").allTextContents();
  assert.ok(answers.some((a) => /= 42/.test(a)), "answered the maths question");
  assert.ok(answers.some((a) => /tiny spring/.test(a)), "answered about the text it read");
  assert.strictEqual(await page.textContent("#tour"), "▶ Watch the tour");
  await page.close();
});
