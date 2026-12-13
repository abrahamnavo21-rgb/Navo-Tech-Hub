/**
 * Global AI Agent — Cloudflare Worker (the backend)
 * =================================================
 *
 * This file runs on Cloudflare's network (300+ cities worldwide), so your
 * agent answers fast for anyone, anywhere.
 *
 * Its jobs:
 *   1. Keep your Claude API key SECRET (it never reaches the visitor's browser).
 *   2. Give Claude "tools" it can choose to use — this is what makes it an
 *      AGENT, not just a chatbot.
 *   3. Run the "agent loop": ask Claude -> if it wants a tool, run the tool ->
 *      give the result back -> repeat until Claude has a final answer.
 *
 * Your API key is stored as a secret named ANTHROPIC_API_KEY (see README.md).
 */

// ---------------------------------------------------------------------------
// SETTINGS — safe to change
// ---------------------------------------------------------------------------

// The AI model. Change to any model your Anthropic account supports.
// Tip: a smaller/cheaper model keeps costs low when many people use your agent.
const MODEL = "claude-sonnet-5-5";

// The agent's personality and purpose. Edit this to make it YOUR agent
// (a tutor, a business assistant, customer support, etc.).
const SYSTEM_PROMPT = `You are Navo, a friendly and helpful AI assistant made by Navo Tech Hub.
You help people from all over the world. Reply in the same language the user writes in.
Be clear, concise and kind. If you are unsure, say so rather than guessing.
Use your tools when they help: use "calculate" for any math, and
"get_current_time" when someone asks about the time or date somewhere.`;

// Limits that protect you from huge bills if your agent gets popular or abused.
const MAX_TOKENS = 1024;        // max length of one AI reply
const MAX_AGENT_STEPS = 5;      // max tool-use rounds per question
const MAX_MESSAGES = 20;        // max conversation turns we accept
const MAX_MESSAGE_CHARS = 4000; // max characters in a single message

// ---------------------------------------------------------------------------
// TOOLS — the actions your agent can take
// ---------------------------------------------------------------------------
// Each tool has a name, a description (Claude reads this to decide when to use
// it), and an input_schema (what information the tool needs).
// To add a new ability, add a tool here AND a matching case in runTool().

const TOOLS = [
  {
    name: "calculate",
    description:
      "Evaluate a math expression exactly. Supports + - * / ^ and parentheses. " +
      "Use this for ANY arithmetic instead of calculating in your head.",
    input_schema: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The math expression, e.g. '(12.5 * 4) / 2 + 3^2'",
        },
      },
      required: ["expression"],
    },
  },
  {
    name: "get_current_time",
    description:
      "Get the current date and time, optionally in a specific time zone. " +
      "Use this when the user asks what time or date it is somewhere.",
    input_schema: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description:
            "An IANA time zone like 'Africa/Lagos', 'America/New_York' or " +
            "'Asia/Tokyo'. Leave empty for UTC.",
        },
      },
    },
  },
];

// Runs a tool when Claude asks for it, and returns the result as text.
function runTool(name, input) {
  try {
    if (name === "calculate") {
      const result = safeCalculate(String(input.expression || ""));
      return `Result: ${result}`;
    }

    if (name === "get_current_time") {
      const timezone = input.timezone || "UTC";
      const formatted = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        dateStyle: "full",
        timeStyle: "long",
      }).format(new Date());
      return `Current time in ${timezone}: ${formatted}`;
    }

    return `Error: unknown tool "${name}"`;
  } catch (err) {
    // Send errors back to Claude as text so it can explain or try again.
    return `Error: ${err.message}`;
  }
}

// ---------------------------------------------------------------------------
// SAFE CALCULATOR
// ---------------------------------------------------------------------------
// We never use JavaScript's eval() — it would let anyone run code on your
// server. Instead this small parser only understands numbers and math symbols.

function safeCalculate(expression) {
  const tokens = expression.match(/\d+(\.\d+)?|[+\-*/^()]/g);
  if (!tokens || tokens.join("") !== expression.replace(/\s+/g, "")) {
    throw new Error("Only numbers and + - * / ^ ( ) are allowed");
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  // Grammar (lowest to highest priority): + -  ->  * /  ->  ^  ->  numbers/()
  function parseAddSub() {
    let value = parseMulDiv();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const right = parseMulDiv();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseMulDiv() {
    let value = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = next();
      const right = parsePower();
      if (op === "/" && right === 0) throw new Error("Cannot divide by zero");
      value = op === "*" ? value * right : value / right;
    }
    return value;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek() === "^") {
      next();
      return Math.pow(base, parsePower()); // right-associative: 2^3^2 = 2^9
    }
    return base;
  }

  function parseUnary() {
    if (peek() === "-") {
      next();
      return -parseUnary();
    }
    if (peek() === "+") {
      next();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const token = next();
    if (token === "(") {
      const value = parseAddSub();
      if (next() !== ")") throw new Error("Missing closing parenthesis");
      return value;
    }
    if (token !== undefined && /^\d/.test(token)) return parseFloat(token);
    throw new Error("Invalid expression");
  }

  const result = parseAddSub();
  if (pos !== tokens.length) throw new Error("Invalid expression");
  if (!Number.isFinite(result)) throw new Error("Result is not a finite number");
  return Math.round(result * 1e10) / 1e10; // tidy floating-point noise
}

// ---------------------------------------------------------------------------
// THE AGENT LOOP
// ---------------------------------------------------------------------------
// This is the heart of an agent. Claude may answer directly, or it may ask to
// use a tool. When it does, we run the tool, hand back the result, and ask
// again — repeating until Claude gives a final answer.

async function runAgent(messages, apiKey) {
  const conversation = [...messages];
  const toolsUsed = [];

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    const response = await callClaude(conversation, apiKey);

    // No tool requested -> this is Claude's final answer.
    if (response.stop_reason !== "tool_use") {
      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
      return { reply: text || "(no reply)", toolsUsed };
    }

    // Claude wants to use one or more tools. Save its request...
    conversation.push({ role: "assistant", content: response.content });

    // ...run every tool it asked for...
    const toolResults = response.content
      .filter((block) => block.type === "tool_use")
      .map((block) => {
        toolsUsed.push(block.name);
        return {
          type: "tool_result",
          tool_use_id: block.id,
          content: runTool(block.name, block.input || {}),
        };
      });

    // ...and give the results back so Claude can continue.
    conversation.push({ role: "user", content: toolResults });
  }

  return {
    reply: "Sorry, that took too many steps. Please try a simpler question.",
    toolsUsed,
  };
}

// Sends the conversation to Claude's API and returns its response.
async function callClaude(conversation, apiKey) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages: conversation,
    }),
  });

  if (!res.ok) {
    // Log the details privately; never send API errors to visitors.
    console.error("Claude API error", res.status, await res.text());
    throw new Error("AI service error");
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// INPUT CHECKS — never trust what arrives from the internet
// ---------------------------------------------------------------------------

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return "Please send at least one message.";
  }
  if (messages.length > MAX_MESSAGES) {
    return "This conversation is too long. Please start a new chat.";
  }
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") return "Invalid message.";
    if (typeof m.content !== "string" || !m.content.trim()) {
      return "Messages must be non-empty text.";
    }
    if (m.content.length > MAX_MESSAGE_CHARS) {
      return `Messages must be under ${MAX_MESSAGE_CHARS} characters.`;
    }
  }
  if (messages[messages.length - 1].role !== "user") {
    return "The last message must come from the user.";
  }
  return null; // all good
}

// ---------------------------------------------------------------------------
// WEB SERVER — receives requests from your web page
// ---------------------------------------------------------------------------

function corsHeaders(env) {
  return {
    // For safety, set ALLOWED_ORIGIN to your site's address (see README).
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function json(data, status, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(env) },
  });
}

export default {
  async fetch(request, env) {
    // Browsers send an OPTIONS "pre-flight" check before the real request.
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(env) });
    }
    if (request.method !== "POST") {
      return json({ error: "Send a POST request." }, 405, env);
    }
    if (!env.ANTHROPIC_API_KEY) {
      return json({ error: "Server is missing its API key." }, 500, env);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON." }, 400, env);
    }

    const problem = validateMessages(body.messages);
    if (problem) return json({ error: problem }, 400, env);

    try {
      const result = await runAgent(body.messages, env.ANTHROPIC_API_KEY);
      return json(result, 200, env);
    } catch (err) {
      console.error(err);
      return json(
        { error: "The agent is having trouble right now. Please try again." },
        502,
        env
      );
    }
  },
};

// Exported only so the automated tests can check these pieces directly.
export { safeCalculate, runTool, validateMessages };
