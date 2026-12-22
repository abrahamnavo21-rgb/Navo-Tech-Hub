// Checks the card scanner (scanner/): reading rules, and the page in a real hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

require("../scanner/js/card.js");
const Card = globalThis.Card;

// The reader runs in a web worker, which needs a real web address, not file://.
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
let server, browser, base;
before(async () => {
  server = http.createServer((req, res) => {
    let file = path.join(ROOT, path.normalize(new globalThis.URL(req.url, "http://x").pathname));
    if (file.endsWith(path.sep)) file += "index.html";
    fs.readFile(file, (error, body) => {
      res.writeHead(error ? 404 : 200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      res.end(body);
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
});
after(async () => { await browser.close(); server.close(); });

async function open(options = {}) {
  const page = await browser.newPage(options);
  const errors = [], outside = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.context().on("request", (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(base)) outside.push(r.url()); });
  await page.goto(`${base}/scanner/`);
  return { page, errors, outside };
}

// A made-up card using a public test number.
async function picture(number, expiry) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 630 } });
  await page.setContent(`<body style="margin:0;background:#1d3a8a;color:#fff;font:64px monospace;width:1000px;height:630px">
    <p style="position:absolute;left:70px;top:270px;margin:0">${number}</p>
    <p style="position:absolute;left:420px;top:420px;margin:0;font-size:46px">${expiry}</p></body>`);
  const buffer = await page.screenshot();
  await page.close();
  return { name: "card.png", mimeType: "image/png", buffer };
}

test("finds real numbers and dates, rejects look-alikes", () => {
  assert.strictEqual(Card.findNumber("12\n4111 1111 1111 1111\n88"), "4111111111111111");
  assert.strictEqual(Card.findNumber("7 5555 5555 5555 4444"), "5555555555554444");
  assert.strictEqual(Card.findNumber("3782 822463 10005"), "378282246310005");
  assert.strictEqual(Card.findNumber("4111 1111 1111 1112"), "");
  assert.strictEqual(Card.findNumber("0000 0000 0000 0000"), "");
  assert.strictEqual(Card.brand("5061000000000000"), "Verve");
  assert.strictEqual(Card.findExpiry("01/22  09/29"), "09/29");
  assert.strictEqual(Card.findExpiry("13/29 111/29"), "");
  assert.strictEqual(Card.mask("4111111111111111"), "•••• •••• •••• 1111");
  assert.strictEqual(Card.expired("11/26", new Date(2026, 11, 1)), true);
  assert.strictEqual(Card.expired("12/26", new Date(2026, 11, 31)), false);
});

test("reads a photo, hides the number, and clears it", async () => {
  const { page, errors, outside } = await open();
  await page.setInputFiles("#photo", await picture("4111 1111 1111 1111", "09/29"));
  await page.waitForFunction(() => /Card read|No card|Couldn't/.test(document.querySelector("#status").textContent), null, { timeout: 60000 });
  assert.strictEqual(await page.inputValue("#number"), "•••• •••• •••• 1111", await page.textContent("#status"));
  assert.strictEqual(await page.inputValue("#expiry"), "09/29");
  await page.click("#show");
  assert.strictEqual(await page.inputValue("#number"), "4111 1111 1111 1111");
  await page.click("#clear");
  assert.strictEqual(await page.inputValue("#number"), "");
  assert.strictEqual(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  assert.deepStrictEqual([errors, outside], [[], []]);
  await page.close();
});

test("reads a card held in the camera frame, then turns the camera off", async () => {
  const card = await picture("5555 5555 5555 4444", "09/29");
  const { page, errors } = await open({ viewport: { width: 390, height: 844 } });
  // Stand in for the camera: a 4:3 picture with the card where the frame is.
  await page.evaluate((src) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 960;
      const g = canvas.getContext("2d");
      const draw = () => { g.fillStyle = "#777"; g.fillRect(0, 0, 1280, 960); g.drawImage(img, 77, 125, 1126, 710); };
      draw();
      setInterval(draw, 100);
      return canvas.captureStream(10);
    };
  }, `data:image/png;base64,${card.buffer.toString("base64")}`);
  await page.click("#start");
  await page.waitForFunction(() => /Card read/.test(document.querySelector("#status").textContent), null, { timeout: 60000 });
  assert.strictEqual(await page.inputValue("#number"), "•••• •••• •••• 4444");
  assert.strictEqual(await page.inputValue("#expiry"), "09/29");
  assert.strictEqual(await page.isVisible("#video"), false);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("camera starts and stops; typing is checked; fits a phone", async () => {
  const { page, errors } = await open({ viewport: { width: 360, height: 740 } });
  await page.click("#start");
  await page.waitForSelector("#stop:visible");
  await page.click("#stop");
  assert.strictEqual(await page.evaluate(() => document.querySelector("#video").srcObject), null);
  await page.fill("#number", "4111111111111112");
  assert.match(await page.textContent("#check"), /wrong digit/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepStrictEqual(errors, []);
  await page.close();
});
