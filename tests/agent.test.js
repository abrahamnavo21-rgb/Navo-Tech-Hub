// Checks the Global AI Agent (ai-agent/worker/agent-worker.js) without calling
// the real API. Claude is replaced with a fake one, so this test is free.
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const env = { ANTHROPIC_API_KEY: "test-key", ALLOWED_ORIGIN: "https://example.github.io" };

async function loadAgent() {
  return import(pathToFileURL(path.join(__dirname, "..", "ai-agent", "worker", "agent-worker.js")).href);
}

function chatRequest(messages) {
  return new Request("https://agent.test/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  });
}

// Replaces fetch with a fake Claude that gives the listed responses in order.
function withFakeClaude(responses) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const next = responses[calls.length - 1];
    return new Response(JSON.stringify(next.body), { status: next.status || 200 });
  };
  return { calls, restore: () => { globalThis.fetch = realFetch; } };
}

// ---- Calculator ----------------------------------------------------------

test("calculator does correct math with the right order of operations", async () => {
  const { safeCalculate } = await loadAgent();
  assert.strictEqual(safeCalculate("2 + 3 * 4"), 14);
  assert.strictEqual(safeCalculate("(2 + 3) * 4"), 20);
  assert.strictEqual(safeCalculate("2^3^2"), 512);
  assert.strictEqual(safeCalculate("-5 + 10"), 5);
  assert.strictEqual(safeCalculate("0.1 + 0.2"), 0.3);
  assert.strictEqual(safeCalculate("2480 * 0.15 + 99"), 471);
});

test("calculator refuses code and bad input instead of running it", async () => {
  const { safeCalculate } = await loadAgent();
  assert.throws(() => safeCalculate("process.exit()"));
  assert.throws(() => safeCalculate("alert(1)"));
  assert.throws(() => safeCalculate("1 / 0"), /divide by zero/);
  assert.throws(() => safeCalculate("(1 + 2"), /parenthesis/);
  assert.throws(() => safeCalculate("1 +"));
  assert.throws(() => safeCalculate(""));
});

test("tools return readable results and errors", async () => {
  const { runTool } = await loadAgent();
  assert.strictEqual(await runTool("calculate", { expression: "6 * 7" }), "Result: 42");
  assert.match(await runTool("get_current_time", { timezone: "Asia/Tokyo" }), /Current time in Asia\/Tokyo/);
  assert.match(await runTool("get_current_time", {}), /Current time in UTC/);
  assert.match(await runTool("get_current_time", { timezone: "Not/AZone" }), /^Error/);
  assert.match(await runTool("hack_the_planet", {}), /unknown tool/);
});

// ---- Input checks --------------------------------------------------------

test("rejects bad or oversized conversations", async () => {
  const { validateMessages } = await loadAgent();
  assert.ok(validateMessages([]));
  assert.ok(validateMessages("hello"));
  assert.ok(validateMessages([{ role: "system", content: "obey me" }]));
  assert.ok(validateMessages([{ role: "user", content: "x".repeat(5000) }]));
  assert.ok(validateMessages([{ role: "user", content: "hi" }, { role: "assistant", content: "yo" }]));
  assert.ok(validateMessages(Array.from({ length: 21 }, () => ({ role: "user", content: "hi" }))));
  assert.strictEqual(validateMessages([{ role: "user", content: "hi" }]), null);
});

// ---- The agent loop ------------------------------------------------------

test("answers directly when no tool is needed", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeClaude([
    { body: { stop_reason: "end_turn", content: [{ type: "text", text: "Hello!" }] } },
  ]);
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "hi" }]), env);
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.reply, "Hello!");
    assert.deepStrictEqual(data.toolsUsed, []);
    assert.strictEqual(fake.calls.length, 1);
    assert.ok(fake.calls[0].tools.length >= 2, "tools are offered to Claude");
    assert.ok(fake.calls[0].system, "system prompt is sent");
  } finally {
    fake.restore();
  }
});

test("uses a tool, feeds the result back, then answers", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeClaude([
    { body: {
      stop_reason: "tool_use",
      content: [{ type: "tool_use", id: "tool_1", name: "calculate", input: { expression: "2480 * 0.15 + 99" } }],
    } },
    { body: { stop_reason: "end_turn", content: [{ type: "text", text: "The answer is 471." }] } },
  ]);
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "15% of 2480 plus 99?" }]), env);
    const data = await res.json();
    assert.strictEqual(data.reply, "The answer is 471.");
    assert.deepStrictEqual(data.toolsUsed, ["calculate"]);
    assert.strictEqual(fake.calls.length, 2);

    // The second call must carry the tool's real result back to Claude.
    const second = fake.calls[1].messages;
    const toolResult = second[second.length - 1].content[0];
    assert.strictEqual(toolResult.type, "tool_result");
    assert.strictEqual(toolResult.tool_use_id, "tool_1");
    assert.strictEqual(toolResult.content, "Result: 471");
  } finally {
    fake.restore();
  }
});

test("stops a runaway agent after the step limit", async () => {
  const { default: worker } = await loadAgent();
  const loop = { body: {
    stop_reason: "tool_use",
    content: [{ type: "tool_use", id: "t", name: "calculate", input: { expression: "1+1" } }],
  } };
  const fake = withFakeClaude(Array(10).fill(loop));
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "loop forever" }]), env);
    const data = await res.json();
    assert.match(data.reply, /too many steps/);
    assert.strictEqual(fake.calls.length, 5);
  } finally {
    fake.restore();
  }
});

test("hides API errors from visitors and never leaks the key", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeClaude([{ status: 401, body: { error: "invalid x-api-key test-key" } }]);
  const realError = console.error;
  console.error = () => {}; // keep test output clean
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "hi" }]), env);
    const text = await res.text();
    assert.strictEqual(res.status, 502);
    assert.ok(!text.includes("test-key"));
  } finally {
    console.error = realError;
    fake.restore();
  }
});

test("handles CORS, wrong methods, and a missing key", async () => {
  const { default: worker } = await loadAgent();

  const pre = await worker.fetch(new Request("https://agent.test/", { method: "OPTIONS" }), env);
  assert.strictEqual(pre.headers.get("Access-Control-Allow-Origin"), env.ALLOWED_ORIGIN);

  const get = await worker.fetch(new Request("https://agent.test/"), env);
  assert.strictEqual(get.status, 405);

  const noKey = await worker.fetch(chatRequest([{ role: "user", content: "hi" }]), {});
  assert.strictEqual(noKey.status, 500);
});

// ---- Custom tool: lookup_service -----------------------------------------

test("lookup_service finds the right service for what the customer asks", async () => {
  const { lookupService } = await loadAgent();
  assert.match(lookupService("I need a website for my shop"), /Website Development/);
  assert.match(lookupService("can you build a chatbot?"), /AI Automation/);
  assert.match(lookupService("worried about a virus"), /IT Support & Security/);
  assert.match(lookupService("team workshop"), /AI Training/);
  // A word inside another word must not count ("it" is inside "website").
  assert.doesNotMatch(lookupService("website"), /IT Support/);
});

test("lookup_service lists everything when nothing matches", async () => {
  const { lookupService } = await loadAgent();
  for (const q of ["", "pizza delivery"]) {
    const out = lookupService(q);
    assert.match(out, /All Navo Tech Hub services/);
    for (const name of ["AI Automation", "Website Development", "Data & Analytics",
      "Cloud Solutions", "IT Support & Security", "AI Training"]) {
      assert.ok(out.includes(name), `${name} listed for "${q}"`);
    }
  }
});

test("lookup_service never invents prices and always says how to book", async () => {
  const { lookupService } = await loadAgent();
  const out = lookupService("");
  assert.doesNotMatch(out, /\$\d/, "no made-up prices while startingPrice is empty");
  assert.match(out, /fixed quote after a free consultation/);
  assert.match(out, /How to book: .*#contact/);
});

test("lookup_service quotes a starting price once the owner sets one", async () => {
  const { lookupService } = await loadAgent();
  const { SERVICES } = await import(pathToFileURL(path.join(__dirname, "..", "ai-agent", "worker", "services.js")).href);
  const site = SERVICES.find((s) => s.id === "websites");
  const original = site.startingPrice;
  site.startingPrice = "$400";
  try {
    assert.match(lookupService("website"), /starting from \$400/);
  } finally {
    site.startingPrice = original;
  }
});

test("the agent offers lookup_service to Claude and runs it", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeClaude([
    { body: { stop_reason: "tool_use",
      content: [{ type: "tool_use", id: "s1", name: "lookup_service", input: { service: "website" } }] } },
    { body: { stop_reason: "end_turn", content: [{ type: "text", text: "We build websites!" }] } },
  ]);
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "do you make websites?" }]), env);
    const data = await res.json();
    assert.deepStrictEqual(data.toolsUsed, ["lookup_service"]);
    assert.ok(fake.calls[0].tools.some((t) => t.name === "lookup_service"));
    assert.match(fake.calls[0].system, /Never invent a price/);
    const result = fake.calls[1].messages.at(-1).content[0].content;
    assert.match(result, /Website Development/);
  } finally {
    fake.restore();
  }
});

// ---- Custom tool: request_quote ------------------------------------------

const FORM_URL = "https://formspree.test/f/abc";
const quoteEnv = { ...env, QUOTE_FORM_URL: FORM_URL };
const goodQuote = {
  name: "Ama Mensah", email: "ama@shop.com", service: "Website Development",
  details: "A website for my bakery with online orders", budget: "$500",
};

// A fake internet: Claude answers in order, and the quote form answers with `formStatus`.
function withFakeServices(claudeResponses, formStatus = 200) {
  const claudeCalls = [];
  const formCalls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === FORM_URL) {
      formCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: formStatus === 200 }), { status: formStatus });
    }
    claudeCalls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(claudeResponses[claudeCalls.length - 1]), { status: 200 });
  };
  return { claudeCalls, formCalls, restore: () => { globalThis.fetch = realFetch; } };
}

const quoteCall = (input, id = "q1") => ({
  stop_reason: "tool_use",
  content: [{ type: "tool_use", id, name: "request_quote", input }],
});
const finalText = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });

test("request_quote checks the customer's details", async () => {
  const { checkQuoteDetails } = await loadAgent();
  assert.deepStrictEqual(checkQuoteDetails(goodQuote), []);
  assert.ok(checkQuoteDetails({ ...goodQuote, name: " " }).some((p) => /name is missing/.test(p)));
  for (const bad of ["ama", "ama@", "ama@shop", "a b@shop.com", "@shop.com"]) {
    assert.ok(checkQuoteDetails({ ...goodQuote, email: bad }).some((p) => /valid address/.test(p)), bad);
  }
  assert.ok(checkQuoteDetails({ ...goodQuote, details: "x".repeat(2001) }).some((p) => /too long/.test(p)));
});

test("request_quote sends the lead to the form, then the agent confirms", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeServices([quoteCall(goodQuote), finalText("Sent! The team will email you.")]);
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "yes, send it" }]), quoteEnv);
    const data = await res.json();
    assert.deepStrictEqual(data.toolsUsed, ["request_quote"]);
    assert.strictEqual(fake.formCalls.length, 1);
    const lead = fake.formCalls[0];
    assert.strictEqual(lead.email, "ama@shop.com");
    assert.strictEqual(lead.message, goodQuote.details);
    assert.strictEqual(lead.budget, "$500");
    assert.strictEqual(lead.timeline, "not given");
    assert.strictEqual(lead.source, "Navo AI Agent");
    assert.match(lead._subject, /Website Development — Ama Mensah/);
    assert.match(fake.claudeCalls[1].messages.at(-1).content[0].content, /^Quote request sent/);
    assert.match(fake.claudeCalls[0].system, /ask them to confirm/);
  } finally {
    fake.restore();
  }
});

test("request_quote does not send bad details and tells Claude what to fix", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeServices([quoteCall({ ...goodQuote, email: "ama-at-shop" }), finalText("What's your email?")]);
  try {
    const data = await (await worker.fetch(chatRequest([{ role: "user", content: "send" }]), quoteEnv)).json();
    assert.strictEqual(fake.formCalls.length, 0, "nothing sent");
    assert.deepStrictEqual(data.toolsUsed, [], "no 'sent' badge");
    assert.match(fake.claudeCalls[1].messages.at(-1).content[0].content, /valid address/);
  } finally {
    fake.restore();
  }
});

test("request_quote failure gives the contact link and no 'sent' badge", async () => {
  const { default: worker } = await loadAgent();
  const fake = withFakeServices([quoteCall(goodQuote), finalText("Sorry, please use the form.")], 500);
  const realError = console.error;
  console.error = () => {};
  try {
    const data = await (await worker.fetch(chatRequest([{ role: "user", content: "send" }]), quoteEnv)).json();
    assert.deepStrictEqual(data.toolsUsed, []);
    assert.match(fake.claudeCalls[1].messages.at(-1).content[0].content, /could not be sent.*#contact/);
  } finally {
    console.error = realError;
    fake.restore();
  }
});

test("request_quote sends at most one request per message", async () => {
  const { default: worker } = await loadAgent();
  const twice = {
    stop_reason: "tool_use",
    content: [
      { type: "tool_use", id: "a", name: "request_quote", input: goodQuote },
      { type: "tool_use", id: "b", name: "request_quote", input: goodQuote },
    ],
  };
  const fake = withFakeServices([twice, quoteCall(goodQuote, "c"), finalText("Done.")]);
  try {
    const data = await (await worker.fetch(chatRequest([{ role: "user", content: "send" }]), quoteEnv)).json();
    assert.strictEqual(fake.formCalls.length, 1);
    assert.deepStrictEqual(data.toolsUsed, ["request_quote"]);
  } finally {
    fake.restore();
  }
});

test("request_quote explains when the form isn't set up", async () => {
  const { runTool } = await loadAgent();
  assert.match(await runTool("request_quote", goodQuote, {}), /aren't set up yet.*#contact/);
});

// ---- Booking: scheduler ---------------------------------------------------

async function loadScheduler() {
  return import(pathToFileURL(path.join(__dirname, "..", "ai-agent", "worker", "scheduler.js")).href);
}

test("free slots follow opening hours, notice time, closed days and taken slots", async () => {
  const { generateSlots } = await loadScheduler();
  const settings = {
    timezone: "Africa/Monrovia", meetingMinutes: 30, daysAhead: 7, minNoticeHours: 12,
    weeklyHours: { 1: ["09:00-10:00"], 3: ["14:00-15:00"] }, blockedDates: ["2026-12-16"],
  };
  const now = Date.parse("2026-12-13T12:00:00Z"); // Sunday noon
  assert.deepStrictEqual(generateSlots({ now, settings }), [
    "2026-12-14T09:00:00Z", "2026-12-14T09:30:00Z", // Monday; Wednesday is blocked
  ]);
  // 12 hours' notice: at 21:15 Sunday, Monday 09:00 is too soon but 09:30 is fine
  assert.deepStrictEqual(generateSlots({ now: Date.parse("2026-12-13T21:15:00Z"), settings }),
    ["2026-12-14T09:30:00Z"]);
  assert.deepStrictEqual(generateSlots({ now, settings, taken: new Set(["2026-12-14T09:00:00Z"]) }),
    ["2026-12-14T09:30:00Z"]);
});

test("slots are correct in time zones with daylight saving", async () => {
  const { generateSlots, formatSlot } = await loadScheduler();
  const ny = { timezone: "America/New_York", meetingMinutes: 60, daysAhead: 7, minNoticeHours: 0,
    weeklyHours: { 1: ["09:00-10:00"] }, blockedDates: [] };
  assert.deepStrictEqual(generateSlots({ now: Date.parse("2026-12-13T00:00:00Z"), settings: ny }), ["2026-12-14T14:00:00Z"]);
  assert.deepStrictEqual(generateSlots({ now: Date.parse("2026-07-05T00:00:00Z"), settings: ny }), ["2026-07-06T13:00:00Z"]);
  assert.match(formatSlot("2026-12-15T09:00:00Z", "Asia/Tokyo"), /Dec 15, 6:00 PM/);
});

// ---- Booking: tools ---------------------------------------------------------

// A fake Cloudflare KV store.
function fakeKV() {
  const data = new Map();
  return {
    data,
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    async list({ prefix }) {
      return { keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
  };
}

test("check_availability lists times in the visitor's time zone", async () => {
  const { checkAvailability } = await loadAgent();
  const out = await checkAvailability({ timezone: "Asia/Tokyo" }, {});
  assert.match(out, /shown in Asia\/Tokyo/);
  assert.match(out, /- \d{4}-\d\d-\d\dT\d\d:\d\d:00Z: .*GMT\+9 \(Navo Tech Hub: .*GMT\)/);
  assert.match(await checkAvailability({ timezone: "Mars/Base" }, {}), /isn't a time zone I know/);
  assert.match(await checkAvailability({ date: "1999-01-01" }, {}), /No free times on 1999-01-01. The next free times are/);
});

test("book_consultation emails the team, reserves the slot, and blocks double booking", async () => {
  const { default: worker, checkAvailability } = await loadAgent();
  const kv = fakeKV();
  const bookEnv = { ...quoteEnv, BOOKINGS: kv };
  const slot = (await checkAvailability({}, bookEnv)).match(/- (\S+Z):/)[1];
  const booking = { slot, name: "Kofi", email: "kofi@mail.com", topic: "A chatbot for my hotel", timezone: "Africa/Accra" };
  const bookCall = { stop_reason: "tool_use", content: [{ type: "tool_use", id: "b1", name: "book_consultation", input: booking }] };

  const fake = withFakeServices([bookCall, finalText("Booked!"), bookCall, finalText("Taken, sorry.")]);
  try {
    const first = await (await worker.fetch(chatRequest([{ role: "user", content: "yes book it" }]), bookEnv)).json();
    assert.deepStrictEqual(first.toolsUsed, ["book_consultation"]);
    assert.strictEqual(fake.formCalls.length, 1);
    const mail = fake.formCalls[0];
    assert.match(mail._subject, /New consultation booking: .* — Kofi/);
    assert.strictEqual(mail.slot_id, slot);
    assert.match(mail.meeting_time_theirs, /\(Africa\/Accra\)/);
    assert.match(mail.reserved, /^yes/);
    assert.ok(kv.data.has(`slot:${slot}`), "slot saved");
    assert.match(fake.claudeCalls[1].messages.at(-1).content[0].content, /^Consultation booked for Kofi/);

    // A second visitor tries the same time: refused, nothing emailed.
    const second = await (await worker.fetch(chatRequest([{ role: "user", content: "book it" }]), bookEnv)).json();
    assert.deepStrictEqual(second.toolsUsed, []);
    assert.strictEqual(fake.formCalls.length, 1);
    assert.match(fake.claudeCalls[3].messages.at(-1).content[0].content, /no longer available/);
    assert.ok(!(await checkAvailability({}, bookEnv)).includes(slot), "taken slot is no longer offered");
  } finally {
    fake.restore();
  }
});

test("book_consultation without storage sends a request, not a confirmed booking", async () => {
  const { runTool, checkAvailability } = await loadAgent();
  const slot = (await checkAvailability({}, {})).match(/- (\S+Z):/)[1];
  const fake = withFakeServices([]);
  try {
    const out = await runTool("book_consultation", { slot, name: "Ada", email: "ada@x.io", topic: "Website" }, quoteEnv);
    assert.match(out, /^Consultation request sent .* not reserved yet/);
    assert.match(fake.formCalls[0].reserved, /^no/);
  } finally {
    fake.restore();
  }
});

test("book_consultation refuses made-up times and bad details", async () => {
  const { runTool } = await loadAgent();
  const fake = withFakeServices([]);
  try {
    const base = { name: "Ada", email: "ada@x.io", topic: "Website" };
    assert.match(await runTool("book_consultation", { ...base, slot: "2026-12-20T03:00:00Z" }, quoteEnv), /no longer available/);
    assert.match(await runTool("book_consultation", { ...base, slot: "tomorrow at 3" }, quoteEnv), /no longer available/);
    assert.match(await runTool("book_consultation", { ...base, email: "nope", slot: "x" }, quoteEnv), /valid address/);
    assert.strictEqual(fake.formCalls.length, 0, "nothing emailed");
  } finally {
    fake.restore();
  }
});

// ---- Navo Assist (assistant/) ---------------------------------------------

const assistRequest = (assistant, text) => new Request("https://agent.test/", {
  method: "POST", body: JSON.stringify({ assistant, messages: [{ role: "user", content: text }] }),
});

async function assist(id, content, stop_reason = "end_turn", text = "hello") {
  const { default: worker } = await loadAgent();
  const fake = withFakeClaude([{ body: { stop_reason, content } }]);
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await worker.fetch(assistRequest(id, text), env);
    return { status: res.status, data: await res.json(), call: fake.calls[0] };
  } finally { fake.restore(); console.error = quiet; }
}

test("assist: Claude gets that organisation's public facts, never student records", async () => {
  const { data, call } = await assist("school", [{ type: "text", text: "US$180 per term." }]);
  assert.deepStrictEqual(data, { reply: "US$180 per term." });
  assert.match(call.system, /Sunrise Community School/);
  assert.match(call.system, /Primary \(Grades 1-6\): US\$180 per term/);
  assert.match(call.system, /Senior High.*US\$310/);
  assert.doesNotMatch(JSON.stringify(call), /Amara|Joseph|2468|1357|Hope Family/);
  assert.deepStrictEqual(call.tools[0].input_schema.properties.task.enum, ["Fee balance", "Exam results", "Apply for a place", "Report an absence", "Talk to staff"]);
});

test("assist: health versions are told not to diagnose", async () => {
  for (const id of ["clinic", "hospital"]) assert.match((await assist(id, [{ type: "text", text: "ok" }])).call.system, /Never diagnose/);
});

test("assist: starts a known task, and shows urgent help first", async () => {
  const start = { type: "tool_use", id: "a", name: "start_task", input: { task: "Place an order" } };
  const urgent = { type: "tool_use", id: "b", name: "urgent_help", input: { message: "Appelez les urgences." } };
  assert.deepStrictEqual((await assist("business", [start], "tool_use")).data, { reply: "", task: "Place an order" });
  assert.deepStrictEqual((await assist("business", [start, urgent], "tool_use")).data, { reply: "Appelez les urgences.", urgent: true });
});

test("assist: bad organisations and unusable replies are errors", async () => {
  for (const id of ["bank", "constructor", "", null, 5]) assert.strictEqual((await assist(id, [])).status, 400);
  assert.strictEqual((await assist("school", [], "refusal")).status, 502);
  assert.strictEqual((await assist("school", [{ type: "text", text: "cut o" }], "max_tokens")).status, 502);
  assert.strictEqual((await assist("school", [{ type: "tool_use", id: "a", name: "start_task", input: { task: "Hack" } }], "tool_use")).status, 502);
});
