// Checks the Staff Desk sales page and the free checklist (staff/).
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const url = (f) => pathToFileURL(path.join(__dirname, "../staff", f)).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function open(file, { answer = 200, ...options } = {}) {
  const page = await browser.newPage(options), errors = [], sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Nothing in these tests reaches the real form service.
  await page.exposeFunction("keep", (x) => { sent.push(JSON.parse(x)); });
  await page.addInitScript((status) => { window.fetch = async (_, o) => { await window.keep(o.body); return new Response("{}", { status }); }; }, answer);
  await page.goto(url(file));
  return { page, errors, sent };
}

test("the example uses the same reminder days as the app", async () => {
  const rules = fs.readFileSync(path.join(__dirname, "../staff-desk/staffdesk/rules.py"), "utf8");
  const days = JSON.parse(rules.match(/REMIND_DAYS = (\[.*\])/)[1]);
  const { page, errors } = await open("index.html");
  assert.deepStrictEqual(await page.evaluate(() => StaffPlan(864e5 * 1000, 0).days.map((d) => d.n)), [...days, 0]);
  const plan = (d) => page.evaluate((n) => StaffPlan(864e5 * (100 + n), 864e5 * 100), d);
  assert.deepStrictEqual([(await plan(-1)).status, (await plan(0)).status, (await plan(60)).status, (await plan(61)).status], ["expired", "soon", "soon", "valid"]);
  // The app sends a mark that was missed at once (stage() in rules.py), then carries on.
  assert.deepStrictEqual((await plan(45)).days.map((d) => [d.n, d.now]), [[60, true], [30, false], [14, false], [7, false], [1, false], [0, false]]);
  assert.deepStrictEqual((await plan(10)).days.map((d) => d.n), [14, 7, 1, 0]);
  assert.deepStrictEqual((await plan(0)).days.map((d) => d.n), [0]);
  assert.match(await page.textContent("#days li"), /Today.*45 days left/);
  await page.fill("#expires", "2020-01-01");
  assert.match(await page.textContent("#left"), /expired/);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

for (const file of ["index.html", "checklist.html"]) {
  test(`${file}: the form needs a way to answer, and says if sending failed`, async () => {
    const { page, sent, errors } = await open(file);
    await page.click("#ask button");
    await page.fill("#ask [name=name]", "Test");
    await page.click("#ask button");
    assert.match(await page.textContent("#ask .status"), /phone number or an email/);
    assert.strictEqual(sent.length, 0);
    await page.fill("#ask [name=phone]", "0886000000");
    await page.click("#ask button");
    await page.waitForSelector("#ask .status.ok");
    const got = sent;
    assert.strictEqual(got.length, 1);
    assert.strictEqual(got[0].phone, "0886000000");
    assert.ok(got[0].page && !("email" in got[0]));
    assert.deepStrictEqual(errors, []);
    await page.close();
    const bad = await open(file, { answer: 500 });
    await bad.page.fill("#ask [name=name]", "Test");
    await bad.page.fill("#ask [name=phone]", "0886000000");
    await bad.page.click("#ask button");
    await bad.page.waitForSelector("#ask .status.bad");
    assert.match(await bad.page.textContent("#ask .status"), /not sent.*\+231/);
    await bad.page.close();
  });

  test(`${file}: fits a small phone and every link leads somewhere`, async () => {
    const { page } = await open(file, { viewport: { width: 320, height: 600 } });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const href of await page.$$eval("a:not([hidden])", (a) => a.map((x) => x.href))) {
      if (!href.startsWith("file:")) { assert.match(href, /^tel:\+231/); continue; }
      const u = new URL(href), f = decodeURIComponent(u.pathname);
      assert.ok(fs.existsSync(f.endsWith("/") ? f + "index.html" : f), href);
    }
    await page.close();
  });
}

test("the checklist prints on two pages", async () => {
  const { page } = await open("checklist.html");
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  assert.strictEqual(pdf.match(/\/Type\s*\/Page\b/g).length, 2);
  await page.close();
});
