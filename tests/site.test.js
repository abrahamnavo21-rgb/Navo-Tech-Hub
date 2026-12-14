// Automatic checks for the website. Run with:  npm test
// It starts a tiny local web server, opens the site in a real
// (hidden) browser, and checks that everything works.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".jpg": "image/jpeg" };
let server, browser, baseUrl;

before(async () => {
  server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    const file = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function openPage(options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(baseUrl);
  return { page, errors, context };
}

test("page loads with title, all sections and no errors", async () => {
  const { page, errors, context } = await openPage();
  assert.match(await page.title(), /Navo Tech Hub/);
  for (const id of ["services", "process", "about", "faq", "contact"]) {
    assert.ok(await page.locator(`#${id}`).isVisible(), `section #${id} should be visible`);
  }
  assert.strictEqual(await page.locator(".card").count(), 6);
  const video = page.locator("#video video");
  assert.ok(await video.isVisible(), "promo video should be visible");
  const src = await video.locator("source").getAttribute("src");
  const res = await page.request.get(baseUrl + src);
  assert.strictEqual(res.status(), 200, "promo video file should exist");
  assert.ok((await res.body()).length > 1_000_000, "promo video file should not be empty");
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test("search engine details are valid", async () => {
  const { page, context } = await openPage();
  const data = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.strictEqual(data.name, "Navo Tech Hub");
  assert.match(await page.locator('link[rel="canonical"]').getAttribute("href"), /^https:\/\//);
  assert.match(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8"), /<loc>https:\/\/.+<\/loc>/);
  await context.close();
});

test("business details are filled in from config.js", async () => {
  const { page, context } = await openPage();
  const cfg = await page.evaluate(() => window.SITE_CONFIG);
  assert.strictEqual(await page.locator('[data-config="email"]').textContent(), cfg.email);
  assert.strictEqual(await page.locator('[data-config="email"]').getAttribute("href"), `mailto:${cfg.email}`);
  assert.strictEqual(await page.locator("#year").textContent(), String(new Date().getFullYear()));
  await context.close();
});

test("chat assistant opens, answers questions and closes", async () => {
  const { page, errors, context } = await openPage();
  await page.click(".chat-launcher");
  assert.ok(await page.locator("#chat-panel").isVisible());
  await page.waitForSelector(".chat-messages .bubble-bot");

  // Suggested question button
  await page.click(".chat-suggestions button >> nth=1"); // "How much does it cost?"
  await page.waitForFunction(() => document.querySelectorAll(".chat-messages .bubble-bot:not(.typing)").length >= 2);
  assert.match(await page.locator(".chat-messages .bubble-bot").last().textContent(), /fixed quote/);

  // Typed question
  await page.fill("#chat-text", "Can you build me a website?");
  await page.press("#chat-text", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".chat-messages .bubble-bot:not(.typing)").length >= 3);
  assert.match(await page.locator(".chat-messages .bubble-bot").last().textContent(), /websites/);

  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#chat-panel").isHidden());
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test("built-in answers pick the right topic", async () => {
  const { page, context } = await openPage();
  const answer = (q) => page.evaluate((q) => window.__navoChat.localAnswer(q), q);
  assert.match(await answer("Hi there"), /Hello/);
  assert.match(await answer("What services do you offer?"), /We offer/);
  assert.match(await answer("Is my data safe?"), /Security/);
  assert.match(await answer("Do you sell pizza"), /contact form/); // fallback
  await context.close();
});

test("chat uses the AI endpoint when configured, and falls back if it fails", async () => {
  const { page, context } = await openPage();
  let sentBody = null;
  await page.route("https://ai.example.test/", async (route) => {
    sentBody = JSON.parse(route.request().postData());
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ reply: "Hello from Claude!" }) });
  });
  await page.evaluate(() => { window.SITE_CONFIG.aiEndpoint = "https://ai.example.test/"; });
  await page.click(".chat-launcher");
  await page.fill("#chat-text", "hello");
  await page.press("#chat-text", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".chat-messages .bubble-bot:not(.typing)").length >= 2);
  assert.strictEqual(await page.locator(".chat-messages .bubble-bot").last().textContent(), "Hello from Claude!");
  assert.deepStrictEqual(sentBody, { messages: [{ role: "user", content: "hello" }] });

  // Now make the AI fail: the built-in answer should be used instead
  await page.unroute("https://ai.example.test/");
  await page.route("https://ai.example.test/", (route) => route.fulfill({ status: 500, body: "boom" }));
  await page.fill("#chat-text", "how much does it cost");
  await page.press("#chat-text", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".chat-messages .bubble-bot:not(.typing)").length >= 3);
  assert.match(await page.locator(".chat-messages .bubble-bot").last().textContent(), /fixed quote/);
  await context.close();
});

test("contact form checks for missing information", async () => {
  const { page, context } = await openPage();
  await page.click("#contact-form button[type=submit]");
  assert.match(await page.locator(".form-status").textContent(), /Please fill in/);
  assert.ok(await page.locator("#name").evaluate((el) => el.classList.contains("invalid")));
  await context.close();
});

test("contact form sends to Formspree when configured", async () => {
  const { page, context } = await openPage();
  await page.route("https://forms.example.test/", (route) =>
    route.fulfill({ contentType: "application/json", body: "{}" }));
  await page.evaluate(() => { window.SITE_CONFIG.formEndpoint = "https://forms.example.test/"; });
  await page.fill("#name", "Test Person");
  await page.fill("#email", "test@example.com");
  await page.fill("#message", "Hello!");
  await page.click("#contact-form button[type=submit]");
  await page.waitForSelector(".form-status.ok");
  assert.match(await page.locator(".form-status").textContent(), /Thank you/);
  await context.close();
});

test("mobile layout: menu button works and nothing overflows sideways", async () => {
  const { page, errors, context } = await openPage({ viewport: { width: 375, height: 740 } });
  assert.ok(await page.locator(".nav-toggle").isVisible());
  assert.ok(await page.locator("#nav-menu").isHidden());
  await page.click(".nav-toggle");
  assert.ok(await page.locator("#nav-menu").isVisible());
  await page.click('#nav-menu a[href="#services"]');
  assert.ok(await page.locator("#nav-menu").isHidden());
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `page is ${overflow}px too wide on mobile`);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
