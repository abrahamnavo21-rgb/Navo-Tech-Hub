// Checks Navo Fees (fees/): the money rules, and the page in a real hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

require("../fees/js/ledger.js");
const L = globalThis.NavoLedger;
const T = "2027-02-10";
const school = (over = {}) => L.newSchool({ name: "Test School", currency: "LRD", term: "T1", start: "2027-01-04", end: "2027-03-29", payTo: "MoMo 0880", ...over });
const kid = (s, over = {}) => L.addStudent(s, { name: "Mary Kollie", cls: "G4", guardian: "Ruth", phone: "0886000000", fee: 1200000, rhythm: "monthly", ...over }, "2027-01-04");
const pay = (s, k, amount, over = {}) => L.recordPayment(s, k, { amount, method: "Cash", ref: "", date: T, ...over });

let browser, server, base;
before(async () => {
  const root = path.join(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split("?")[0]));
    if (file.endsWith(path.sep)) file += "index.html";
    fs.readFile(file, (e, data) => { res.writeHead(e ? 404 : 200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }); res.end(data); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/fees/`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

test("money is read exactly, and unclear amounts are refused", () => {
  for (const [t, want] of [["1500", 150000], ["L$1,500", 150000], ["US$ 12.50", 1250], ["19.99", 1999], ["1,50", null], ["-5", null], ["0", null], ["abc", null], ["", null], ["1.234", null]])
    assert.strictEqual(L.parseMoney(t), want, t);
  assert.strictEqual(L.money(150050, "LRD"), "L$1,500.50");
});

test("every plan adds up to the fee exactly and ends in the term", () => {
  for (const currency of ["LRD", "USD"]) for (const rhythm of Object.keys(L.RHYTHMS)) for (const total of [1, 99, 9999, 1200000, 1234567]) {
    const p = L.makePlan(total, { rhythm, start: "2027-01-04", end: "2027-03-29", currency });
    assert.strictEqual(p.reduce((a, x) => a + x.amount, 0), total);
    assert.ok(p.every((x) => x.amount > 0 && x.due <= "2027-03-29"));
  }
  assert.strictEqual(L.addMonths("2027-01-31", 1), "2027-02-28");
  assert.strictEqual(L.addMonths("2027-12-31", 2), "2028-02-29");
});

test("shows who is on track, late or paid", () => {
  const s = school(), k = kid(s); // L$4,000 on 4 Jan, 4 Feb, 4 Mar
  assert.deepStrictEqual(k.plan.map((p) => p.amount), [400000, 400000, 400000]);
  assert.strictEqual(L.standing(k, "2027-01-04").state, "ontrack", "due today is not late");
  pay(s, k, 500000);
  let st = L.standing(k, T);
  assert.deepStrictEqual([st.state, st.daysLate, st.behind, st.next.amount], ["late", 6, 300000, 300000]);
  pay(s, k, 300000);
  assert.strictEqual(L.standing(k, T).state, "ontrack");
  pay(s, k, 450000);
  st = L.standing(k, T);
  assert.deepStrictEqual([st.state, st.balance], ["paid", -50000]);
});

test("a new plan spreads only what is owed, and the family is no longer late", () => {
  const s = school(), k = kid(s);
  pay(s, k, 200000);
  L.changePlan(k, { rhythm: "weekly", start: "2027-02-12", end: "2027-03-29", currency: "LRD" }, T);
  assert.strictEqual(k.plan.reduce((a, x) => a + x.amount, 0), k.fee);
  assert.strictEqual(L.standing(k, T).state, "ontrack");
  assert.strictEqual(L.standing(k, "2027-02-13").daysLate, 1);
});

test("a transaction number can't be used twice, even next term", () => {
  const s = school(), a = kid(s), b = kid(s, { name: "John Doe" });
  const p = pay(s, a, 100000, { method: "MTN MoMo", ref: "ab 123" });
  assert.throws(() => pay(s, b, 100000, { method: "MTN MoMo", ref: "AB123" }), /already used for Mary Kollie/);
  assert.throws(() => pay(s, b, 100000, { method: "Bank" }), /transaction number/);
  L.newTerm(s, { term: "T2", start: "2027-04-05", end: "2027-06-30" });
  assert.throws(() => pay(s, b, 100000, { method: "MTN MoMo", ref: "AB123" }), /already used/);
  assert.strictEqual(p.receipt, 1);
});

test("cancelled payments stay in the record but don't count", () => {
  const s = school(), k = kid(s);
  pay(s, k, 100000, { method: "Bank", ref: "X1" });
  assert.throws(() => L.cancelPayment(k, 1, " ", T), /why/);
  L.cancelPayment(k, 1, "Wrong student", T);
  assert.strictEqual(L.paidSoFar(k), 0);
  assert.strictEqual(k.payments.length, 1);
  pay(s, k, 100000, { method: "Bank", ref: "X1" }); // the reference is free again
});

test("a new term carries debts and credit, without counting them twice", () => {
  const s = school(), owes = kid(s), credit = kid(s);
  pay(s, owes, 1000000);
  pay(s, credit, 1300000);
  L.newTerm(s, { term: "T2", start: "2027-04-05", end: "2027-06-30" });
  assert.deepStrictEqual([owes.fee, credit.fee], [1400000, 1100000]);
  L.newTerm(s, { term: "T3", start: "2027-09-01", end: "2027-12-15" });
  assert.strictEqual(owes.fee, 2600000);
});

test("phone numbers become international", () => {
  for (const [t, want] of [["0886 689 494", "231886689494"], ["886689494", "231886689494"], ["+231 886 689 494", "231886689494"], ["+1 202 555 0100", "12025550100"], ["12", null], ["", null]])
    assert.strictEqual(L.intlPhone(t), want, t);
});

test("daily total keeps each currency separate", () => {
  const s = school(), k = kid(s);
  pay(s, k, 100000);
  pay(s, k, 185000, { received: { amount: 1000, currency: "USD", rate: 185 } });
  const sum = L.summary(s, T);
  assert.strictEqual(sum.today["Cash (LRD)"].amount, 100000);
  assert.strictEqual(sum.today["Cash (USD)"].amount, 1000);
  assert.strictEqual(sum.collected, 285000);
});

test("reads pasted lists, and reports bad lines", () => {
  const { rows, problems } = L.readList('Name,Class,Parent,Phone,Fee\n"Kollie, Mary",G4,Ruth,0886,"12,000"\nJohn\tG5\tAnn\t0770\t9000\nBad,G1,X,1\nBad2,G1,X,1,free');
  assert.deepStrictEqual(rows.map((r) => [r.name, r.fee]), [["Kollie, Mary", 1200000], ["John", 900000]]);
  assert.strictEqual(problems.length, 2);
});

test("backups restore exactly, broken files are refused, and Excel files are safe", () => {
  const s = school(), k = kid(s, { name: '=HYPERLINK("x")' });
  pay(s, k, 100000);
  assert.deepStrictEqual(L.readBackup(JSON.stringify(s)), JSON.parse(JSON.stringify(s)));
  for (const bad of ["", "null", "{}", JSON.stringify({ ...s, students: [{}] }), JSON.stringify({ ...s, currency: "XXX" })]) assert.throws(() => L.readBackup(bad));
  assert.match(L.toCsv(s, T), /"'=HYPERLINK/);
});

test("a school can be set up, take a payment, and keep it after a reload, even offline", async () => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.click("text=Set up my school");
  const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
  await page.fill("[name=name]", "Hope School");
  await page.fill("[name=term]", "Term 1");
  await page.fill("[name=start]", day(-30));
  await page.fill("[name=end]", day(60));
  await page.click("text=Create my school");
  await page.click("text=Add a student");
  await page.fill("[name=name]", "<img src=x onerror=alert(1)>");
  await page.fill("[name=phone]", "0886689494");
  await page.fill("[name=fee]", "12,000");
  await page.click("dialog button[type=submit]");
  await page.click("dialog >> text=Record payment");
  await page.fill("[name=amount]", "20");
  await page.selectOption("[name=currency]", "USD");
  await page.fill("[name=rate]", "185");
  await page.click("text=Save payment");
  assert.match(await page.textContent(".letter"), /US\$20 \(counted as L\$3,700\)/);
  assert.match(await page.getAttribute("text=Send on WhatsApp", "href"), /^https:\/\/wa\.me\/231886689494\?text=/);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  assert.match(await page.textContent(".totals"), /L\$3,700/);
  assert.strictEqual(await page.locator("main img").count(), 0, "names are shown as text");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a small phone");
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test("two open tabs can't overwrite each other's payments", async () => {
  const context = await browser.newContext();
  const s = school(); kid(s); kid(s, { name: "John Doe" });
  await context.addInitScript((t) => { if (!localStorage.getItem("navo-fees-v1")) localStorage.setItem("navo-fees-v1", t); }, JSON.stringify(s));
  const [a, b] = [await context.newPage(), await context.newPage()];
  await a.goto(base); await b.goto(base);
  const openForm = async (p) => {
    await p.click("text=Students"); await p.locator("li:has-text('John Doe') >> text=Record payment").click();
    await p.fill("[name=amount]", "100");
  };
  await openForm(b); // the form is already open here when the other tab saves
  await openForm(a);
  await a.click("text=Save payment");
  await a.waitForSelector(".letter");
  await b.click("text=Save payment");
  await b.waitForSelector("#toast:popover-open >> text=another tab");
  const saved = JSON.parse(await b.evaluate(() => localStorage.getItem("navo-fees-v1")));
  assert.strictEqual(saved.students[1].payments.length, 1);
  await context.close();
});

test("the sample school never touches real records", async () => {
  const page = await browser.newPage();
  await page.goto(base);
  await page.click("text=Try the sample school");
  assert.match(await page.textContent("#view"), /Princess Sumo/);
  assert.strictEqual(await page.evaluate(() => localStorage.length), 0);
  await page.close();
});
