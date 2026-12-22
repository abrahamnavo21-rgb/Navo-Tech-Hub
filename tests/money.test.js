// Checks the mobile money app: the money rules, the security rules, and the app in a real hidden browser.
const { test, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");
const { chromium } = require("playwright");
const { createApp } = require("../mobile-money/server/index");
const { audit } = require("../mobile-money/server/ledger");
const { convert, parseAmount } = require("../mobile-money/server/money");
const { normalizePhone, COUNTRIES, CURRENCIES } = require("../mobile-money/server/world");

// A stand-in for MTN's test area, so these tests need no keys or internet.
const http = require("node:http");
const SECRET = { deposit: "collection-key", withdraw: "disbursement-key" };
async function fakeMtn() {
  const m = { orders: new Map(), users: new Map(), answer: "SUCCESSFUL", sent: 0, lose: null, tokens: 0 };
  const s = http.createServer(async (req, res) => {
    let text = ""; for await (const c of req) text += c;
    const reply = (code, data) => res.writeHead(code).end(data ? JSON.stringify(data) : "");
    const body = text ? JSON.parse(text) : {}, key = req.headers["ocp-apim-subscription-key"], ref = req.headers["x-reference-id"];
    let p;
    if (!Object.values(SECRET).includes(key)) return reply(401);
    if (req.url === "/v1_0/apiuser") { m.users.set(ref, key); return reply(201); }
    if ((p = /^\/v1_0\/apiuser\/([\w-]+)\/apikey$/.exec(req.url))) return m.users.get(p[1]) === key ? reply(201, { apiKey: "pw" }) : reply(404);
    p = /^\/(collection|disbursement)\/(token\/|v1_0\/(requesttopay|transfer)(?:\/([\w-]+))?)$/.exec(req.url);
    if (!p || key !== `${p[1]}-key`) return reply(401);
    if (p[2] === "token/") {
      const [user, pw] = Buffer.from(req.headers.authorization.split(" ")[1], "base64").toString().split(":");
      if (m.users.get(user) !== key || pw !== "pw") return reply(401);
      m.tokens++;
      return reply(200, { access_token: `t-${p[1]}`, expires_in: 3600 });
    }
    if (req.headers.authorization !== `Bearer t-${p[1]}` || req.headers["x-target-environment"] !== "sandbox") return reply(401);
    if (req.method === "GET") { const o = m.orders.get(p[4]); return o ? reply(200, { ...o, status: m.answer, reason: m.answer === "FAILED" ? "APPROVAL_REJECTED" : undefined }) : reply(404); }
    m.sent++;
    if (m.lose === "request") return req.socket.destroy();
    if (m.orders.has(ref)) return reply(409);
    if (body.currency !== "EUR") return reply(400);
    m.orders.set(ref, body);
    if (m.lose === "answer") return req.socket.destroy();
    reply(202);
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  m.url = `http://127.0.0.1:${s.address().port}`;
  m.close = () => { s.closeAllConnections(); s.close(); };
  return m;
}
// Restarts the app connected to the stand-in. checkEvery is long, so each test decides when to check.
async function withMtn(work, checkEvery = 3600000) {
  const mtn = await fakeMtn(), plain = server, plainBase = base;
  server = createApp({ dbFile: ":memory:", mtn: { keys: SECRET, url: mtn.url }, checkEvery });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  // Pretends the payment was made some minutes ago, then checks with MTN.
  const check = async (minutes = 1) => { server.db.prepare("UPDATE transactions SET created = ? WHERE status = 'waiting'").run(Date.now() - minutes * 60000); await server.waiting.run(); };
  try { await work(mtn, check); assert.ok(audit(server.db)); }
  finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); mtn.close(); server = plain; base = plainBase; }
}

const PIN = "482915";
let browser, server, base, n = 0;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });
beforeEach(async () => {
  server = createApp({ dbFile: ":memory:" });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  assert.ok(audit(server.db), "the ledger must balance after every test");
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

function client() {
  let cookie = "";
  return async (path, body, headers = { "X-App": "1" }) => {
    const res = await fetch(`${base}/api/${path}`, { method: body ? "POST" : "GET", headers: { cookie, ...headers }, body: body && JSON.stringify(body) });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, ...(await res.json()) };
  };
}
async function person(country, phone, name = "Test Person") {
  const call = client();
  assert.strictEqual((await call("register", { name, phone, country, pin: PIN })).status, 200);
  return call;
}
const key = () => `test-key-${String(++n).padStart(12, "0")}`;
async function pay(call, order, extra = {}) {
  const q = await call("quote", order);
  if (q.error) return q;
  return call("pay", { ...order, pin: PIN, onceKey: key(), total: q.total, receive: q.receive, ...extra });
}
const addMoney = (call, amount, currency) => pay(call, { type: "deposit", method: "mobile", amount, currency });
const balance = async (call, currency) => (await call("me")).wallets.find((w) => w.currency === currency)?.balance;

test("every country can register and has a working currency", async () => {
  assert.strictEqual(new Set(COUNTRIES.map((c) => c.code)).size, COUNTRIES.length);
  for (const c of COUNTRIES) {
    assert.ok(CURRENCIES[c.currency] >= 0, c.code);
    assert.ok(normalizePhone(c.dial === "1" ? "2025550123" : "61234567", c.code), c.code);
  }
});

test("one phone written in different ways is one number", () => {
  for (const s of ["0886 689 494", "886689494", "+231 886-689-494", "00231886689494", "٠٨٨٦٦٨٩٤٩٤"]) assert.strictEqual(normalizePhone(s, "LR"), "+231886689494");
  assert.strictEqual(normalizePhone("0707123456", "CI"), "+2250707123456");
  assert.strictEqual(normalizePhone("1 (415) 555-0100", "US"), "+14155550100");
  for (const s of ["", "abc", "12", "+44 7700 900123", "886689494886689494"]) assert.strictEqual(normalizePhone(s, "LR"), null);
});

test("amounts are read exactly, and unclear ones are refused", () => {
  assert.strictEqual(parseAmount("12.5", "USD"), 1250);
  assert.strictEqual(parseAmount("0,29", "EUR"), 29);
  assert.strictEqual(parseAmount("1,234.56", "USD"), 123456);
  assert.strictEqual(parseAmount("500", "UGX"), 500);
  assert.strictEqual(parseAmount("1.234", "KWD"), 1234);
  assert.strictEqual(parseAmount("١٢٫٥", "SAR"), 1250);
  for (const [s, c] of [["1.234", "EUR"], ["1.5", "JPY"], ["-5", "USD"], ["0", "USD"], ["1e5", "USD"], ["", "USD"], ["NaN", "USD"], ["99999999999999999", "USD"]])
    assert.throws(() => parseAmount(s, c), undefined, `${s} ${c}`);
});

test("exchanging back and forth never creates money", () => {
  const rates = Object.fromEntries(server.db.prepare("SELECT * FROM rates").all().map((r) => [r.currency, r.micros]));
  for (const a of Object.keys(rates)) for (const b of Object.keys(rates)) for (const amount of [1, 7, 999, 123457])
    assert.ok(convert(convert(amount, a, b, rates), b, a, rates) <= amount, `${amount} ${a} ${b}`);
});

test("sending in the same currency charges the right fee", async () => {
  const a = await person("LR", "886000001"), b = await person("LR", "886000002", "Ama Mensah");
  await addMoney(a, "1000", "LRD");
  assert.strictEqual((await a("lookup", { phone: "0886000002", country: "LR" })).name, "Ama M.");
  const done = await pay(a, { type: "send", to: "+231886000002", currency: "LRD", amount: "100", note: "Lunch" });
  assert.strictEqual(done.fee, 100);
  assert.strictEqual(await balance(a, "LRD"), 100000 - 10100);
  assert.strictEqual(await balance(b, "LRD"), 10000);
  const [seen] = (await b("history")).items;
  assert.deepStrictEqual([seen.type, seen.note, seen.receive, "fee" in seen], ["received", "Lunch", 10000, false]);
});

test("sending abroad arrives in the other person's currency", async () => {
  const a = await person("US", "2025550101"), b = await person("JP", "9012345678");
  await addMoney(a, "100", "USD");
  assert.strictEqual((await pay(a, { type: "send", to: "+819012345678", currency: "USD", amount: "10" })).receive, 1550);
  assert.strictEqual(await balance(a, "USD"), 10000 - 1015);
  assert.strictEqual(await balance(b, "JPY"), 1550);
});

test("Liberians hold LRD and USD, and US dollars stay US dollars", async () => {
  const a = await person("LR", "886000001"), b = await person("LR", "777000002");
  assert.deepStrictEqual((await a("me")).wallets.map((w) => w.currency), ["LRD", "USD"]);
  await addMoney(a, "100", "USD");
  const done = await pay(a, { type: "send", to: "+231777000002", currency: "USD", amount: "10" });
  assert.deepStrictEqual([done.receive, done.receiveCurrency, done.fee], [1000, "USD", 10]);
  assert.strictEqual(await balance(b, "USD"), 1000);
  assert.strictEqual(await balance(b, "LRD"), 0);
  assert.strictEqual((await b("requests", { to: "+231886000001", amount: "5", currency: "USD" })).status, 200);
  assert.strictEqual((await b("requests", { to: "+231886000001", amount: "5", currency: "EUR" })).error, "no_wallet");
  assert.deepStrictEqual((await a("me")).requests.map((r) => [r.amount, r.currency]), [[500, "USD"]]);
});

test("the same payment sent twice is charged once", async () => {
  const a = await person("LR", "886000001"), b = await person("LR", "886000002");
  await addMoney(a, "1000", "LRD");
  const order = { type: "send", to: "+231886000002", currency: "LRD", amount: "100" }, onceKey = key();
  const all = await Promise.all([1, 2, 3].map(() => pay(a, order, { onceKey })));
  assert.strictEqual(new Set(all.map((x) => x.ref)).size, 1);
  assert.strictEqual(await balance(b, "LRD"), 10000);
  assert.strictEqual((await pay(a, { ...order, amount: "200" }, { onceKey })).status, 409);
});

test("many payments at the same moment cannot overspend", async () => {
  const a = await person("LR", "886000001"), b = await person("LR", "886000002");
  await addMoney(a, "250", "LRD");
  const all = await Promise.all(Array.from({ length: 5 }, () => pay(a, { type: "send", to: "+231886000002", currency: "LRD", amount: "100" })));
  assert.strictEqual(all.filter((x) => x.status === "done").length, 2);
  assert.ok(all.filter((x) => x.status !== "done").every((x) => x.error === "not_enough"));
  assert.strictEqual(await balance(a, "LRD"), 25000 - 20200);
  assert.strictEqual(await balance(b, "LRD"), 20000);
});

test("limits are enforced for one payment and for the day", async () => {
  const a = await person("US", "2025550101");
  assert.strictEqual((await addMoney(a, "1000.01", "USD")).error, "over_limit");
  await addMoney(a, "1000", "USD"); await addMoney(a, "1000", "USD");
  assert.strictEqual((await addMoney(a, "501", "USD")).error, "over_day_limit");
  assert.strictEqual((await addMoney(a, "500", "USD")).status, "done");
});

test("a person pays exactly what they were shown, even if the rate changes", async () => {
  const a = await person("US", "2025550101");
  await addMoney(a, "100", "USD");
  const order = { type: "convert", currency: "USD", toCurrency: "EUR", amount: "10" };
  const q = await a("quote", order);
  server.db.prepare("UPDATE rates SET micros = 500000 WHERE currency = 'EUR'").run();
  assert.strictEqual((await a("pay", { ...order, onceKey: key(), total: q.total, receive: q.receive })).error, "price_changed");
  assert.strictEqual(await balance(a, "USD"), 10000);
  assert.strictEqual((await pay(a, order)).status, "done");
  assert.strictEqual(await balance(a, "EUR"), 500);
});

test("withdrawing and payment requests", async () => {
  const a = await person("KE", "712345678"), b = await person("GH", "241234567");
  await addMoney(a, "5000", "KES");
  await pay(a, { type: "withdraw", method: "cash", currency: "KES", amount: "1000" });
  assert.strictEqual(await balance(a, "KES"), 500000 - 101000);
  assert.strictEqual((await b("requests", { to: "+254712345678", amount: "20", note: "Books" })).status, 200);
  const [r] = (await a("me")).requests;
  assert.strictEqual((await pay(b, { type: "send", requestId: r.id, currency: "GHS" })).error, "request_closed", "only the person asked can pay");
  assert.strictEqual((await pay(a, { type: "send", requestId: r.id, currency: "KES" })).receive, 2000);
  assert.strictEqual(await balance(b, "GHS"), 2000);
  assert.strictEqual((await pay(a, { type: "send", requestId: r.id, currency: "KES" })).error, "request_closed");
});

test("the PIN locks after 5 wrong tries, even when they arrive together", async () => {
  await person("LR", "886000001");
  const guess = (pin) => client()("login", { phone: "886000001", country: "LR", pin });
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => guess(String(300000 + i * 7))));
  assert.strictEqual(all.filter((x) => x.error === "wrong_login").length, 5);
  assert.strictEqual(all.filter((x) => x.error === "pin_locked").length, 7);
  assert.strictEqual((await guess(PIN)).error, "pin_locked");
});

test("money cannot move without the PIN, a session or the app's own header", async () => {
  const a = await person("LR", "886000001");
  await person("LR", "886000002");
  await addMoney(a, "1000", "LRD");
  const order = { type: "send", to: "+231886000002", currency: "LRD", amount: "100" };
  assert.strictEqual((await pay(a, order, { pin: "111222" })).error, "wrong_pin");
  assert.strictEqual((await pay(a, order, { pin: undefined })).error, "wrong_pin");
  assert.strictEqual((await client()("me")).status, 401);
  assert.strictEqual((await a("quote", order, {})).status, 403);
  assert.strictEqual((await a("admin/summary")).status, 404);
  assert.strictEqual(await balance(a, "LRD"), 100000);
  for (const pin of ["123456", "000000", "121212", "12345", 482915]) assert.strictEqual((await client()("register", { name: "New Person", phone: "886000009", country: "LR", pin })).status, 400, String(pin));
});

test("an admin can freeze an account, and server files stay private", async () => {
  const boss = await person("LR", "886000001"), a = await person("LR", "886000002");
  server.db.prepare("UPDATE users SET role = 'admin' WHERE id = 1").run();
  const s = await boss("admin/summary?q=886000002");
  assert.ok(s.ledgerOk && s.people.length === 1);
  await boss("admin/status", { id: s.people[0].id, status: "frozen" });
  assert.strictEqual((await a("me")).status, 401);
  assert.strictEqual((await client()("login", { phone: "886000002", country: "LR", pin: PIN })).error, "frozen");
  for (const p of ["/%2e%2e/server/config.js", "/..%2fserver%2fconfig.js", "/../data/money.db", "/nothing"]) assert.strictEqual((await fetch(base + p)).status, 404);
});

// ---------- MTN's test area ----------
test("MTN: money is added only after MTN approves", () => withMtn(async (mtn, check) => {
  const a = await person("LR", "886000001");
  mtn.answer = "PENDING";
  const tx = await addMoney(a, "150.50", "LRD");
  assert.strictEqual(tx.status, "waiting");
  assert.deepStrictEqual([...mtn.orders.values()][0], { amount: "150.50", currency: "EUR", externalId: tx.ref,
    payer: { partyIdType: "MSISDN", partyId: "231886000001" }, payerMessage: `Navo Pay ${tx.ref}`, payeeNote: `Navo Pay ${tx.ref}` });
  await check();
  assert.strictEqual(await balance(a, "LRD"), 0);
  mtn.answer = "SUCCESSFUL";
  await check(); await check();
  assert.strictEqual(await balance(a, "LRD"), 15050);
  assert.strictEqual((await a(`transaction?id=${tx.id}`)).status, "done");
  const b = await person("LR", "886000002");
  assert.strictEqual((await b(`transaction?id=${tx.id}`)).status, 404, "other people cannot look");
  assert.strictEqual(mtn.tokens, 1, "the token is reused");
}));

test("MTN: a withdrawal is set aside, then paid or given back in full", () => withMtn(async (mtn, check) => {
  const a = await person("LR", "886000001");
  await addMoney(a, "1000", "LRD"); await check();
  const out = { type: "withdraw", method: "mobile", currency: "LRD", amount: "600" };
  assert.strictEqual((await pay(a, out)).status, "waiting");
  assert.strictEqual(await balance(a, "LRD"), 100000 - 60600);
  assert.strictEqual((await pay(a, out)).error, "not_enough", "held money cannot be spent");
  mtn.answer = "FAILED"; await check();
  assert.strictEqual(await balance(a, "LRD"), 100000);
  assert.deepStrictEqual((await a("history")).items.map((x) => x.status), ["failed", "done"]);
  mtn.answer = "SUCCESSFUL"; await pay(a, out); await check();
  assert.strictEqual(await balance(a, "LRD"), 100000 - 60600);
  assert.strictEqual(server.db.prepare("SELECT balance FROM wallets WHERE owner = 'hold'").get().balance, 0);
  assert.strictEqual(server.db.prepare("SELECT balance FROM wallets WHERE owner = 'fees'").get().balance, 600);
}));

test("MTN: lost messages never pay twice or lose money", () => withMtn(async (mtn, check) => {
  const a = await person("LR", "886000001");
  mtn.lose = "answer"; // MTN got it, but we never heard back.
  assert.strictEqual((await addMoney(a, "100", "LRD")).status, "waiting");
  mtn.lose = null; await check();
  assert.strictEqual(await balance(a, "LRD"), 10000);
  assert.strictEqual(mtn.sent, 1);
  mtn.lose = "request"; // MTN never got it: it is sent again with the same reference.
  await addMoney(a, "100", "LRD");
  mtn.lose = null; await check(); await check();
  assert.strictEqual(await balance(a, "LRD"), 20000);
  assert.strictEqual(mtn.orders.size, 2);
  mtn.lose = "request"; // It never gets through: the withdrawal is given back.
  await pay(a, { type: "withdraw", method: "mobile", currency: "LRD", amount: "100" });
  const sent = mtn.sent;
  await check(12);
  assert.strictEqual(mtn.sent, sent, "not sent again after 10 minutes");
  assert.strictEqual(await balance(a, "LRD"), 9900);
  server.waiting.nextCheck.clear(); await check(16);
  assert.strictEqual(await balance(a, "LRD"), 20000, "given back in full");
}));

test("MTN: tapping twice asks MTN once, and other methods stay simulated", () => withMtn(async (mtn) => {
  const a = await person("LR", "886000001"), onceKey = key();
  const order = { type: "deposit", method: "mobile", currency: "LRD", amount: "100" };
  await Promise.all([1, 2, 3].map(() => pay(a, order, { onceKey })));
  assert.strictEqual(mtn.sent, 1);
  assert.strictEqual((await pay(a, { ...order, method: "bank" })).status, "done");
  assert.strictEqual(mtn.sent, 1);
}));

// ---------- The app itself ----------
async function phone(options = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "en-US", ...options });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 4\d\d|ERR_/.test(m.text())) page.errors.push(m.text()); });
  await page.goto(base);
  return page;
}
async function signUp(page, name, country, number) {
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Country").selectOption(country);
  await page.getByLabel("Phone number").fill(number);
  await page.getByLabel("6-digit PIN").fill(PIN);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.locator(".balance").waitFor();
}
const press = (page, name) => page.getByRole("button", { name, exact: true }).first().click();

test("two people in different countries use the app", async () => {
  const a = await phone(), b = await phone();
  await signUp(a, "Musu Kollie", "LR", "0886000001");
  await signUp(b, "<b>Jean</b> Dupont", "FR", "0612345678");
  await press(a, "Add money");
  await a.getByLabel("Amount").fill("20000");
  await press(a, "Continue"); await press(a, "Confirm");
  await a.getByRole("heading", { name: "Done" }).waitFor();
  await press(a, "Home");

  await press(a, "Send");
  await a.getByLabel("Country").selectOption("FR");
  await a.getByLabel("Phone number").fill("0612345678");
  await press(a, "Continue");
  await a.getByText("<b>Jean</b> D.").waitFor();
  await a.getByLabel("Amount").fill("1800");
  await press(a, "Continue");
  await a.getByText("EUR 8.60").waitFor();
  await a.getByLabel("6-digit PIN").fill("999111");
  await press(a, "Confirm");
  await a.getByText("Wrong PIN.").waitFor();

  // The payment reaches the server but the answer is lost: trying again must not pay twice.
  await a.route("**/api/pay", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await a.getByLabel("6-digit PIN").fill(PIN);
  await press(a, "Confirm");
  await a.getByText("you will not be charged twice").waitFor();
  await press(a, "Confirm");
  await a.getByRole("heading", { name: "Done" }).waitFor();
  await press(a, "Home");
  assert.match(await a.locator(".total").innerText(), /18,173\.00/);

  await b.reload();
  assert.match(await b.locator(".total").innerText(), /8\.60/);
  await b.getByText("Musu Kollie").waitFor();
  assert.deepStrictEqual([...a.errors, ...b.errors], []);
});

test("MTN: the app shows waiting, then the answer", () => withMtn(async (mtn) => {
  mtn.answer = "PENDING";
  const a = await phone();
  await signUp(a, "Musu Kollie", "LR", "0886000001");
  for (const [answer, title] of [["SUCCESSFUL", "Done"], ["FAILED", "Not completed"]]) {
    mtn.answer = "PENDING";
    await press(a, "Add money");
    await a.getByLabel("Amount").fill("500");
    await press(a, "Continue"); await press(a, "Confirm");
    await a.getByRole("heading", { name: "Waiting for approval" }).waitFor();
    mtn.answer = answer;
    await a.getByRole("heading", { name: title }).waitFor();
    await press(a, "Home");
    assert.match(await a.locator(".total").innerText(), /500\.00/);
  }
  assert.deepStrictEqual(a.errors, []);
}, 100));

test("every language fits a small phone, and Arabic reads right to left", async () => {
  const page = await phone({ viewport: { width: 320, height: 640 } });
  await signUp(page, "Musu Kollie", "LR", "0886000001");
  for (const lang of ["en", "fr", "es", "pt", "ar", "sw"]) {
    await page.evaluate((l) => localStorage.setItem("lang", l), lang);
    await page.reload();
    await page.locator(".balance").waitFor();
    assert.strictEqual(await page.evaluate(() => document.documentElement.dir), lang === "ar" ? "rtl" : "ltr");
    for (let i = 0; i < 5; i++) {
      await page.locator(".actions button").nth(i).click();
      await page.locator("form").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} screen ${i}`);
      await page.locator("#tabs button").first().click();
      await page.locator(".balance").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} home`);
    }
  }
  assert.deepStrictEqual(page.errors, []);
});
