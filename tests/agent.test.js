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
  assert.strictEqual(runTool("calculate", { expression: "6 * 7" }), "Result: 42");
  assert.match(runTool("get_current_time", { timezone: "Asia/Tokyo" }), /Current time in Asia\/Tokyo/);
  assert.match(runTool("get_current_time", {}), /Current time in UTC/);
  assert.match(runTool("get_current_time", { timezone: "Not/AZone" }), /^Error/);
  assert.match(runTool("hack_the_planet", {}), /unknown tool/);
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
