// Checks Navo Idea Lab (idea-lab/) in a real hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const URL = pathToFileURL(path.join(__dirname, "../idea-lab/index.html")).href;
const VIEWS = ["next", "discover", "compare", "problem", "customers", "solution", "tools", "budget", "pricing", "marketing", "outreach", "results", "week", "progress"];
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function open(options = {}, init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", ...options });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await page.goto(URL);
  await page.waitForSelector("h1");
  const go = async (v) => { await page.evaluate((h) => { location.hash = h; }, v); await page.waitForTimeout(40); };
  return { page, errors, go, store: () => page.evaluate(() => JSON.parse(localStorage.getItem("navo-idea-lab"))) };
}

test("save, score, activate, plan and validate an idea, and keep it after a reload", async () => {
  const { page, errors, go, store } = await open();
  await go("discover");
  await page.click('[data-act=savelib][data-v=wa-setup]');
  await page.click('[data-act=savelib][data-v=website]');
  await page.click("#new-idea");
  await page.fill("[id='u-draft.name']", "<img src=x onerror=alert(1)> Menu helper");
  for (const k of ["freq", "demand", "income"]) await page.click(`#dscore-${k}-4`);
  for (const k of ["cost", "diff"]) await page.click(`#dscore-${k}-0`);
  await page.click("#dlg .pri");
  await page.waitForFunction(() => document.querySelector("#main .big")?.textContent.startsWith("100"));
  assert.strictEqual(await page.locator("#main img").count(), 0, "typed text is never run as code");
  await page.click(".hero [data-act=activate]");

  await go("budget");
  await page.fill("#i-limit", "5");
  assert.match(await page.textContent("[data-out=bud]"), /\$5 over your limit/);
  await go("pricing");
  await page.fill("#i-price", "50"); await page.fill("#i-cust", "4");
  assert.match(await page.textContent("[data-out=earn]"), /\$190/); // 4 x 50, less 10 for internet
  await go("outreach");
  await page.click("[data-act=addcon]");
  await page.keyboard.type("Test Shop");
  // Tab away and press a button straight after typing: the press must not be lost.
  await page.selectOption("[id$='.stage']", "4");
  await page.selectOption("[id$='.has']", "yes");
  await page.click("[data-act=addcon]");
  assert.strictEqual(await page.locator("[id$='.stage']").count(), 2);
  await go("results");
  assert.match(await page.textContent(".hero h2"), /made a sale/);
  await go("week");
  await page.locator(".week input[type=checkbox]").first().check();
  await page.locator("[data-act=deltask]").nth(1).click();
  await page.click("[data-act=undo]");
  assert.strictEqual(await page.locator(".week .t").count(), 16);
  await page.waitForTimeout(700);

  const docs = await store(), id = docs.settings.active;
  assert.strictEqual(docs[id].contacts[1].name, "Test Shop");
  await page.reload(); await page.waitForSelector(".week");
  assert.strictEqual(await page.locator(".week input:checked").count(), 1);
  assert.deepStrictEqual(errors, []);
});

test("every view fits phone, tablet and laptop screens, before and after saving ideas", async () => {
  for (const width of [360, 720, 1280]) {
    const { page, errors, go } = await open({ viewport: { width, height: 800 } });
    for (const full of [false, true]) {
      if (full) { await go("discover"); await page.click('[data-act=savelib][data-v=captions]'); await page.click('[data-act=openidea]'); await page.click("[data-act=activate]"); await go("outreach"); await page.click("[data-act=addcon]"); await go("results"); await page.click("[data-act=addtest]"); }
      for (const v of VIEWS) {
        await go(v);
        const wide = await page.evaluate(() => { const w = innerWidth; return document.documentElement.scrollWidth > w ? "page" : [...document.querySelectorAll("#main *")].filter((e) => !e.closest(".strip") && e.getBoundingClientRect().right > w + 1).map((e) => e.className || e.tagName)[0]; });
        assert.ok(!wide, `${v} at ${width}px: ${wide}`);
      }
    }
    assert.deepStrictEqual(errors, []);
  }
});

test("account saving: private to the person, and typing is not disturbed by another device", async () => {
  const { page, errors, go } = await open({}, () => {
    const rows = {}, subs = []; let path;
    const fire = () => subs.forEach((f) => f({ metadata: { fromCache: false }, docs: Object.entries(rows).map(([id, d]) => ({ id, data: () => Object.freeze(d) })) }));
    window.fake = { rows, fire, path: () => path };
    const db = { collection: (p) => { path = p; return { onSnapshot: (f) => { subs.push(f); setTimeout(fire, 20); }, doc: (id) => ({ set: async (d) => { rows[id] = d; fire(); }, delete: async () => { delete rows[id]; fire(); } }) }; } };
    window.claude = { use: async (n) => (n === "db" ? db : { id: async () => "me1" }) };
  });
  assert.strictEqual(await page.evaluate(() => fake.path()), "data/users/me1");
  assert.deepStrictEqual(await page.evaluate(() => Object.keys(fake.rows)), [], "opening the page saves nothing");
  await go("discover"); await page.click('[data-act=savelib][data-v=cv]'); await page.click("[data-act=openidea]");
  await page.waitForFunction(() => Object.keys(fake.rows).length === 1);
  await page.waitForFunction(() => /Saved to your account/.test(document.querySelector("#saved").textContent));
  await page.focus("#i-words");
  await page.evaluate(() => { const id = Object.keys(fake.rows)[0]; fake.rows[id] = { ...fake.rows[id], name: "Changed on phone" }; fake.fire(); });
  assert.ok(await page.evaluate(() => document.activeElement.id === "i-words"));
  await page.fill("#i-words", "I lost an order");
  await page.click("h1");
  await page.waitForFunction(() => document.querySelector("#i-name").value === "Changed on phone");
  await page.waitForFunction(() => { const d = Object.values(fake.rows)[0]; return d.words === "I lost an order" && d.name === "Changed on phone"; });
  assert.deepStrictEqual(errors, []);
});
