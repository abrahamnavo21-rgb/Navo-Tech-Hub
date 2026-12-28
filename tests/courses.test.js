// Checks Navo Courses (courses/): the course files, and the app in a real hidden browser,
// including with the web server switched off.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { build, readSource } = require("../courses/tools/build.js");
const Pack = globalThis.CoursePack;

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "courses");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const load = (id) => JSON.parse(fs.readFileSync(path.join(DIR, `packs/${id}.json`), "utf8"));

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function serve(override = {}) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, p);
    if (!(p in override) && !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(p in override ? override[p] : fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}/courses/`, stop: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}
async function open(url, options) {
  const context = await browser.newContext({ acceptDownloads: true, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector("html[data-ready]");
  return { context, page, errors };
}
const getCourse = async (page, title) => {
  await page.getByRole("button", { name: `Download ${title}` }).click();
  await page.getByText("is ready to use without internet").waitFor();
};

test("course files and catalogue match their sources (run: npm run courses)", () => {
  for (const [name, text] of Object.entries(build(DIR))) {
    assert.strictEqual(fs.readFileSync(path.join(DIR, name), "utf8"), text, name);
  }
});

test("every lesson has text, a quiz and an explanation for each answer", () => {
  for (const f of fs.readdirSync(path.join(DIR, "packs"))) {
    for (const l of load(f.slice(0, -5)).lessons) {
      assert.ok(l.quiz.length >= 3 && l.quiz.every((q) => q.why), `${f}: ${l.title}`);
      Pack.blocks(l.body).filter((b) => b.type === "table").forEach((b) => b.rows.forEach((r) => assert.strictEqual(r.length, b.head.length, `${f}: ${l.title}`)));
    }
  }
});

test("lesson text becomes the right blocks", () => {
  const b = Pack.blocks("One\ntwo:\n- a\n- b\n\n## H\n```\n# not a heading\n\n- x\n```\n1. s\n\n| A | B |\n| 1 | 2 |");
  assert.deepStrictEqual(b.map((x) => x.type), ["text", "list", "heading", "code", "steps", "table"]);
  assert.strictEqual(b[3].text, "# not a heading\n\n- x");
  assert.deepStrictEqual(b[5].rows, [["1", "2"]]);
});

test("only https addresses become links", () => {
  assert.deepStrictEqual(Pack.links("See https://a.org/x/. Or javascript:alert(1)"), [{ text: "See " }, { text: "https://a.org/x/", url: "https://a.org/x/" }, { text: ". Or javascript:alert(1)" }]);
});

test("the MIT course keeps its credit and licence, and shows code in its quiz", async () => {
  const c = load("mit-python-6-0001");
  assert.match(c.author, /Ana Bell, Eric Grimson and John Guttag/);
  assert.match(c.licence, /CC BY-NC-SA 4\.0/);
  const site = await serve();
  const { context, page } = await open(site.url, { viewport: { width: 320, height: 640 } });
  await getCourse(page, c.title);
  await page.goto(`${site.url}#/course/${c.id}`);
  assert.ok(await page.getByRole("link", { name: "https://creativecommons.org/licenses/by-nc-sa/4.0/" }).isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto(`${site.url}#/course/${c.id}/${c.lessons[0].id}`);
  assert.match(await page.locator("fieldset pre").first().textContent(), /type\(5\)\nprint/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await context.close(); await site.stop();
});

test("broken or foreign files are refused with a clear message", () => {
  const good = load("databases-sql");
  assert.throws(() => Pack.parse("hello"), /not a Navo course file/);
  assert.throws(() => Pack.parse("null"), /not a Navo course file/);
  assert.throws(() => Pack.validate({ ...good, formatVersion: 2 }), /newer version/);
  assert.throws(() => Pack.validate({ ...good, id: "../x" }), /valid ID/);
  assert.throws(() => Pack.validate({ ...good, licence: "" }), /licence/);
  assert.throws(() => Pack.validate({ ...good, lessons: [good.lessons[0], good.lessons[0]] }), /Lesson 2/);
  assert.throws(() => Pack.validate({ ...good, lessons: [{ ...good.lessons[0], quiz: [{ question: "q", options: ["a", "b"], answer: 5 }] }] }), /broken quiz/);
});

test("the build tool points at the line with a mistake", () => {
  const top = "title: T\nsubject: S\nlevel: L\nversion: 1\nsummary: S\nauthor: A\nsource: S\nlicence: L\n---\n# One\nText\n";
  assert.strictEqual(readSource("t", `${top}? Q\n- a\n* b\n`).lessons[0].quiz[0].answer, 1);
  assert.throws(() => readSource("t", `${top}? Q\n* a\n* b\n`), /line 14: .*only one correct/);
  assert.throws(() => readSource("t", `${top}? Q\n- a\n- b\n`), /broken quiz/);
  assert.throws(() => readSource("t", "title T"), /line 1/);
});

test("study with the server switched off: open, read, quiz, search, progress", async () => {
  const site = await serve();
  const { context, page, errors } = await open(site.url);
  await getCourse(page, "How Computer Networks Work");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await site.stop();
  await assert.rejects(fetch(site.url), "the server is really off");

  await page.reload();
  await page.waitForSelector("html[data-ready]");
  await page.getByRole("link", { name: "My courses" }).click();
  await page.getByRole("link", { name: "Start How Computer Networks Work" }).click();
  await page.getByRole("heading", { name: "What a network is" }).waitFor();

  await page.getByRole("button", { name: "Check answers" }).click();
  await page.getByText("Answer every question first. 3 left.").waitFor();
  await page.getByLabel("Yes, if the computer shares").check();
  await page.getByLabel("The network inside one school").check();
  await page.getByLabel("The router").check(); // wrong on purpose
  await page.getByRole("button", { name: "Check answers" }).click();
  await page.getByText("You got 2 of 3 right").waitFor();

  await page.goto(`${site.url}#/course/computer-networks`);
  await page.getByText("Finished, quiz 67%").waitFor();
  await page.reload();
  await page.getByText("1 of 4 lessons finished").waitFor();

  await page.goto(`${site.url}#/`);
  await page.getByLabel("Search").fill("latency satellite");
  await page.getByRole("link", { name: "Packets and routers" }).click();
  await page.getByRole("heading", { name: "Speed has two parts" }).waitFor();

  await page.goto(`${site.url}#/`);
  await page.getByLabel("Search").fill("");
  await page.getByRole("button", { name: "Download Databases and SQL" }).click();
  await page.getByText("The download stopped. Check your connection").waitFor();
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test("a course file can be passed to another device, then removed", async () => {
  const site = await serve();
  const a = await open(site.url), b = await open(`${site.url}#/mine`);
  await getCourse(a.page, "Databases and SQL");
  await a.page.goto(`${site.url}#/course/databases-sql`);
  const [file] = await Promise.all([a.page.waitForEvent("download"), a.page.getByRole("button", { name: "Share course file" }).click()]);
  assert.strictEqual(file.suggestedFilename(), "databases-sql.navo-course.txt");

  await b.page.setInputFiles("#file", { name: "x.txt", mimeType: "text/plain", buffer: fs.readFileSync(await file.path()) });
  await b.page.getByText('"Databases and SQL" was added.').waitFor();
  b.page.on("dialog", (d) => d.accept());
  await b.page.getByRole("button", { name: "Remove from this device" }).click();
  await b.page.getByText("was removed").waitFor();
  assert.ok(await b.page.getByRole("button", { name: "Download Databases and SQL" }).isVisible());

  await b.page.setInputFiles("#file", { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("not a course") });
  await b.page.getByText("This is not a Navo course file").waitFor();
  assert.deepStrictEqual([...a.errors, ...b.errors], []);
  await a.context.close(); await b.context.close(); await site.stop();
});

test("code hidden in a shared course file never runs", async () => {
  const site = await serve();
  const { context, page } = await open(site.url);
  const bad = '<img src=x onerror="window.hacked=1">';
  const course = { ...load("databases-sql"), id: "bad", title: bad, summary: bad, lessons: [{ id: "one", title: bad, body: `${bad}\n\n- ${bad}\n\n| ${bad} |\n| **${bad}** |`, quiz: [{ question: bad, options: [bad, "b"], answer: 0, why: bad }] }] };
  await page.setInputFiles("#file", { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from(JSON.stringify(course)) });
  await page.getByRole("link", { name: /^Start/ }).click();
  await page.locator("input[type=radio]").first().check();
  await page.getByRole("button", { name: "Check answers" }).click();
  await page.getByText("You got 1 of 1 right").waitFor();
  assert.strictEqual(await page.locator("main img").count(), 0);
  assert.strictEqual(await page.evaluate(() => window.hacked), undefined);
  await context.close(); await site.stop();
});

test("a newer version in the library is offered and keeps progress", async () => {
  const catalogue = JSON.parse(fs.readFileSync(path.join(DIR, "catalogue.json"), "utf8"));
  const site = await serve();
  const { context, page } = await open(site.url);
  await getCourse(page, "Databases and SQL");
  await page.goto(`${site.url}#/course/databases-sql/tables-rows-and-keys`);
  for (const f of await page.locator("fieldset").all()) await f.locator("input").first().check();
  await page.getByRole("button", { name: "Check answers" }).click();
  await page.getByText("marked as finished").waitFor();

  catalogue.courses.find((c) => c.id === "databases-sql").version = 2;
  const pack = JSON.stringify({ ...load("databases-sql"), version: 2 });
  await context.route("**/catalogue.json", (r) => r.fulfill({ json: catalogue }));
  await context.route("**/packs/databases-sql.json", (r) => r.fulfill({ body: pack }));
  await page.goto(`${site.url}#/mine`);
  await page.reload();
  await page.getByRole("button", { name: "Update Databases and SQL" }).click();
  await page.getByText("is ready to use").waitFor();
  assert.strictEqual(await page.getByRole("button", { name: "Update Databases and SQL" }).count(), 0);
  assert.ok(await page.getByText("1 of 4 lessons finished").isVisible());
  await context.close(); await site.stop();
});

test("fits a small phone on every screen", async () => {
  const site = await serve();
  const { context, page, errors } = await open(site.url, { viewport: { width: 320, height: 640 } });
  await getCourse(page, "Databases and SQL");
  for (const hash of ["#/", "#/mine", "#/course/databases-sql", "#/course/databases-sql/joining-tables", "#/nowhere"]) {
    await page.goto(site.url + hash);
    await page.locator("main h1").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash);
  }
  assert.deepStrictEqual(errors, []);
  await context.close(); await site.stop();
});
