// Checks the AI connector (worker/ai-worker.js) without calling the real API.
// The real Claude API is replaced with a fake one, so this test is free.
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ORIGIN = "https://example.github.io";
const env = { ANTHROPIC_API_KEY: "test-key", ALLOWED_ORIGIN: ORIGIN };

async function loadWorker() {
  return (await import(pathToFileURL(path.join(__dirname, "..", "worker", "ai-worker.js")).href)).default;
}

function chatRequest(messages, origin = ORIGIN) {
  return new Request("https://worker.test/", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ messages }),
  });
}

function withFakeApi(responseBody, status = 200) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(responseBody), { status });
  };
  return { calls, restore: () => { globalThis.fetch = realFetch; } };
}

test("sends a correct request to Claude and returns the reply", async () => {
  const worker = await loadWorker();
  const fake = withFakeApi({ stop_reason: "end_turn", content: [{ type: "text", text: "Hi there!" }] });
  try {
    const res = await worker.fetch(chatRequest([
      { role: "assistant", content: "welcome" },   // should be dropped: must start with user
      { role: "user", content: "hello" },
    ]), env);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(await res.json(), { reply: "Hi there!" });
    assert.strictEqual(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);

    const call = fake.calls[0];
    assert.strictEqual(call.url, "https://api.anthropic.com/v1/messages");
    assert.strictEqual(call.init.headers["x-api-key"], "test-key");
    assert.strictEqual(call.init.headers["anthropic-version"], "2026-10-21");
    assert.strictEqual(call.body.model, "claude-opus-5-5");
    assert.deepStrictEqual(call.body.messages, [{ role: "user", content: "hello" }]);
    assert.ok(call.body.system.includes("Navo Tech Hub"));
  } finally { fake.restore(); }
});

test("rejects other websites", async () => {
  const worker = await loadWorker();
  const res = await worker.fetch(chatRequest([{ role: "user", content: "hi" }], "https://evil.example"), env);
  assert.strictEqual(res.status, 403);
});

test("answers the browser's CORS pre-check", async () => {
  const worker = await loadWorker();
  const res = await worker.fetch(new Request("https://worker.test/", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
  assert.strictEqual(res.status, 204);
});

test("handles a declined request politely", async () => {
  const worker = await loadWorker();
  const fake = withFakeApi({ stop_reason: "refusal", content: [] });
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "hi" }]), env);
    assert.match((await res.json()).reply, /contact form/);
  } finally { fake.restore(); }
});

test("hides API errors from visitors", async () => {
  const worker = await loadWorker();
  const fake = withFakeApi({ error: { message: "secret detail" } }, 401);
  const log = console.log; console.log = () => {};
  try {
    const res = await worker.fetch(chatRequest([{ role: "user", content: "hi" }]), env);
    assert.strictEqual(res.status, 502);
    assert.doesNotMatch(await res.text(), /secret detail/);
  } finally { fake.restore(); console.log = log; }
});

test("allows the Navo website by default, without extra settings", async () => {
  const worker = await loadWorker();
  const fake = withFakeApi({ stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] });
  try {
    const keyOnly = { ANTHROPIC_API_KEY: "test-key" };
    const good = await worker.fetch(chatRequest([{ role: "user", content: "hi" }], "https://abrahamnavo21-rgb.github.io"), keyOnly);
    assert.strictEqual(good.status, 200);
    const bad = await worker.fetch(chatRequest([{ role: "user", content: "hi" }], "https://evil.example"), keyOnly);
    assert.strictEqual(bad.status, 403);
  } finally { fake.restore(); }
});

test("refuses bad input", async () => {
  const worker = await loadWorker();
  const res = await worker.fetch(chatRequest([]), env);
  assert.strictEqual(res.status, 400);
});
