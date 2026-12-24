// Checks Navo Assist (assistant/): the conversations, and the page in a real hidden browser.
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

require("../assistant/js/brain.js");
require("../assistant/js/data.js");
const { AssistBrain, ASSIST_DATA: DATA } = globalThis;
const NOW = () => new Date(2027, 0, 13, 10); // a Wednesday
const bot = (id) => new AssistBrain(DATA[id], NOW);
const say = (b, ...messages) => messages.map((m) => b.send(m)).pop();

const URL = pathToFileURL(path.join(__dirname, "../assistant/index.html")).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

test("every menu choice and follow-up leads somewhere", () => {
  for (const org of Object.values(DATA)) {
    const names = [...Object.keys(org.intents), "Menu"];
    const offered = [org.menu, ...Object.values(org.intents).map((i) => i.options || []), ...Object.values(org.flows).map((f) => f.next || [])].flat();
    offered.forEach((o) => assert.ok(names.includes(o), `${org.id}: ${o}`));
    Object.values(org.intents).forEach((i) => assert.ok(i.answer || org.flows[i.flow]));
  }
});

test("questions in people's own words reach the right answer", () => {
  const cases = [
    ["school", "How much are fees for grade 5?", /Primary.*US\$180 per term/s],
    ["school", "when are the exams for grade 11", /Senior High.*Monday 1 February/s],
    ["school", "homework for class 8 please", /page 41/],
    ["school", "When does next term start?", /Monday 8 March/],
    ["school", "What is my child's fee balance?", /student ID/],
    ["school", "My child is absent today", /student ID/],
    ["clinic", "How much is a malaria test?", /Malaria test: US\$4/],
    ["clinic", "My son has a fever", /can't diagnose/],
    ["clinic", "I want to see a doctor", /Which day/],
    ["hospital", "When can I visit my mother?", /11:00 to 13:00/],
    ["hospital", "I need an eye doctor", /Which day/],
    ["hospital", "Where is the maternity ward?", /first floor, Block A/],
    ["hospital", "Are my test results ready?", /can't share test results/],
    ["business", "How much is a bag of rice?", /Rice, 25 kg bag: US\$18/],
    ["business", "I want to order a solar lamp", /How many/],
    ["business", "Where is my order?", /order number/],
    ["business", "Do you deliver?", /Town centre/],
    ["school", "who won the football", /don't want to guess/],
  ];
  for (const [id, q, want] of cases) assert.match(say(bot(id), q).text, want, `${id}: ${q}`);
});

test("private student details need the right ID and PIN", () => {
  const b = bot("school");
  assert.doesNotMatch(say(b, "Fee balance", "SCS-104").text, /Amara|110/);
  const ok = b.send("2468");
  assert.ok(ok.masked);
  assert.match(ok.text, /Balance: US\$70/);
  assert.match(b.send("Exam results").text, /Average: 80.3%/, "signed in for this chat");
  b.start();
  assert.match(b.send("Exam results").text, /student ID/, "restart signs out");
});

test("three wrong PINs lock sign-in, and unknown IDs look the same", () => {
  const known = bot("school"), unknown = bot("school");
  assert.strictEqual(say(known, "Fee balance", "104", "0000").text, say(unknown, "Fee balance", "999", "0000").text);
  assert.match(say(known, "104", "1111", "104", "2222").text, /locked/);
  assert.match(say(known, "Fee balance", "104").text, /locked/);
  assert.match(say(bot("school"), "Fee balance", "constructor 1", "1").text, /don't match/);
});

test("an application is confirmed before it reaches staff", () => {
  const b = bot("school");
  say(b, "I want to apply for a place", "Mary Kollie");
  assert.match(say(b, "Sam Kollie", "2", "abc").text, /phone number/);
  const check = b.send("0770 000 000");
  assert.ok(!check.record);
  assert.match(check.text, /Please check:/);
  assert.deepStrictEqual(b.send("1").record, { title: "Admission application", fields: { Parent: "Mary Kollie", Child: "Sam Kollie", Class: "Primary (Grades 1-6)", Phone: "0770 000 000" } });
});

test("cancel sends nothing, and an absence never shows the PIN to staff", () => {
  const b = bot("school");
  assert.ok(!say(b, "Report an absence", "104", "2468", "Today", "Doctor visit", "Cancel").record);
  const { record } = say(b, "Report an absence", "Tomorrow", "Travelling", "yes");
  assert.match(record.fields.Student, /Amara K/);
  assert.ok(!JSON.stringify(record).includes("2468") && !("PIN" in record.fields));
});

test("appointments skip weekends and never double-book", () => {
  const b = bot("clinic");
  const days = say(b, "Book an appointment", "1").options;
  assert.deepStrictEqual(days, ["Thursday 14 January", "Friday 15 January", "Monday 18 January"]);
  assert.ok(say(b, "1", "09:00", "Ada Obi", "07700000", "yes").record);
  assert.ok(!say(b, "Book an appointment", "1", "1").options.includes("09:00"));
});

test("an order adds up", () => {
  const { record } = say(bot("business"), "I want to order a solar lamp", "3", "Outside town", "Kofi Mensah", "0240000000", "yes");
  assert.strictEqual(record.fields.Total, "US$47");
});

test("emergencies are caught in every sector, even in the middle of a task", () => {
  for (const id of Object.keys(DATA)) for (const m of ["She can't breathe", "she can’t breathe", "my baby is having convulsions", "he is not breathing", "bleeding heavily", "I want to kill myself"]) {
    const b = bot(id);
    b.send("Talk to staff");
    const r = b.send(m);
    assert.ok(r.urgent && r.record.urgent, `${id}: ${m}`);
    assert.match(r.text, /emergency number/);
  }
  assert.ok(!say(bot("clinic"), "Book an appointment").urgent);
});

test("SMS text is plain, numbered and counted", () => {
  const text = AssistBrain.toSms(bot("school").start());
  assert.match(text, /\n1\. Fees\n2\. Fee balance/);
  assert.ok(/^[\x20-\x7e\n]*$/.test(text));
  assert.deepStrictEqual([160, 161, 306, 307].map((n) => AssistBrain.smsParts("a".repeat(n))), [1, 2, 2, 3]);
  assert.strictEqual(AssistBrain.toSms({ text: "Très bien 😊 ê", options: [] }), "Très bien  ê");
  assert.deepStrictEqual(["é".repeat(160), "ê".repeat(71)].map(AssistBrain.smsParts), [1, 2]);
});

async function open(options = {}, ai) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, ...options });
  if (ai) {
    await page.route("**/ai-agent/js/config.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'window.AGENT_CONFIG = { workerUrl: "https://agent.test/" };' }));
    await page.route("https://agent.test/", async (r) => r.fulfill({ headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, ...(await ai(JSON.parse(r.request().postData() || "{}"))) }));
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL);
  return { page, errors };
}
const type = async (page, ...texts) => { for (const t of texts) { await page.fill("#message", t); await page.click(".send"); } };

test("page: one conversation across channels, ending in the staff inbox", async () => {
  const { page, errors } = await open();
  await page.click(".choices >> text=Apply for a place");
  await type(page, "Mary <img src=x onerror=alert(1)>", "Sam");
  await page.check("[name=channel][value=sms]");
  assert.match(await page.locator("#chat .bot .say").last().textContent(), /2\. Primary/);
  await type(page, "2", "0770000000");
  await page.check("[name=channel][value=whatsapp]");
  await page.click(".choices >> text=Yes, send it");
  assert.strictEqual(await page.textContent("#inbox-count"), "1");
  assert.match(await page.textContent("#inbox"), /Mary <img/);
  assert.strictEqual(await page.locator("#inbox img, #chat img").count(), 0);
  await page.click("#inbox button");
  assert.strictEqual(await page.textContent("#inbox-count"), "0");
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("page: PIN is hidden, and switching organisation keeps the chat", async () => {
  const { page } = await open();
  await page.click("#try >> text=fee balance");
  await type(page, "SCS-104", "2468");
  assert.doesNotMatch(await page.textContent("#chat"), /2468/);
  await page.check("[name=org][value=clinic]");
  assert.match(await page.textContent("#chat"), /Hope Family Clinic/);
  await page.check("[name=org][value=school]");
  assert.match(await page.textContent("#chat"), /Balance: US\$70/);
  await page.close();
});

test("page: voice reads answers aloud and explains when it can't listen", async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.said = [];
    window.speechSynthesis.speak = (u) => window.said.push(u.text);
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  });
  await page.goto(URL);
  await page.check("[name=channel][value=voice]");
  await type(page, "fees for grade 5");
  assert.match((await page.evaluate(() => said))[0], /180 US dollars per term/);
  await page.click("#mic");
  assert.match(await page.textContent("#channel-note"), /can't listen/);
  await page.close();
});

test("page: on a phone, tapping an example scrolls back to the answer", async () => {
  const { page } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.click("#try button");
  await page.waitForFunction(() => { const r = document.querySelector("#phone").getBoundingClientRect(); return r.top >= 70 && r.bottom <= innerHeight; });
  await page.close();
});

const last = (page) => page.locator("#chat .bot:last-child .say");

test("page with AI: answers questions, starts tasks, and never sends private details", async () => {
  const sent = [];
  const { page } = await open({}, (body) => {
    sent.push(body);
    const q = body.messages.at(-1).content;
    return { json: /solde/.test(q) ? { reply: "Bien sûr.", task: "Fee balance" } : /respire/.test(q) ? { reply: "Appelez les urgences.", urgent: true } : { reply: "C'est US$180." } };
  });
  await page.click(".choices >> text=Exam dates");
  await type(page, "1");
  assert.strictEqual(sent.length, 0, "taps and numbers need no AI");
  await type(page, "Combien coûte la classe 5 ?");
  await page.waitForFunction(() => /C'est US\$180/.test(document.querySelector("#chat").textContent));
  await type(page, "Quel est mon solde ?");
  await page.waitForFunction(() => /student ID/.test(document.querySelector("#chat .bot:last-child").textContent));
  assert.match(await last(page).textContent(), /^Bien sûr/);
  await type(page, "SCS-104", "2468");
  assert.match(await last(page).textContent(), /US\$70/);
  assert.strictEqual(sent.length, 2);
  await type(page, "Elle ne respire plus");
  await page.waitForSelector("#inbox li.urgent");
  assert.strictEqual(sent[2].assistant, "school");
  assert.match(JSON.stringify(sent[2]), /Exam week/, "public answers give context");
  assert.doesNotMatch(JSON.stringify(sent), /2468|104|Amara|US\$70/);
  await type(page, "She can't breathe");
  assert.strictEqual(sent.length, 3, "a clear emergency is answered at once, without waiting for AI");
  await page.close();
});

test("page with AI: falls back to ready-made answers when the AI fails", async () => {
  const { page, errors } = await open({}, () => ({ status: 502, json: { error: "down" } }));
  await type(page, "How much are fees for grade 5?");
  await page.waitForFunction(() => /US\$180 per term/.test(document.querySelector("#chat").textContent));
  assert.match(await page.textContent("#channel-note"), /can't be reached/);
  assert.deepStrictEqual(errors, []);
  await page.close();
});

test("page with AI: a slow answer stays with its own organisation", async () => {
  let release;
  const { page } = await open({}, async () => { await new Promise((r) => (release = r)); return { json: { reply: "Late school answer" } }; });
  await type(page, "tell me about music lessons");
  await page.check("[name=org][value=clinic]");
  while (!release) await page.waitForTimeout(20);
  release();
  await page.waitForTimeout(200);
  assert.doesNotMatch(await page.textContent("#chat"), /Late school/);
  await page.check("[name=org][value=school]");
  assert.match(await page.textContent("#chat"), /Late school/);
  await page.close();
});

for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [1366, 768]]) {
  test(`page: fits a ${w} by ${h} screen`, async () => {
    const { page, errors } = await open({ viewport: { width: w, height: h } });
    for (const c of ["web", "whatsapp", "sms", "voice"]) {
      await page.check(`[name=channel][value=${c}]`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), c);
    }
    assert.deepStrictEqual(errors, []);
    await page.close();
  });
}
