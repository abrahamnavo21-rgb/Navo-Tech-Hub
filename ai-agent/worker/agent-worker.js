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

import { BUSINESS, SERVICES } from "./services.js";

// ---------------------------------------------------------------------------
// SETTINGS — safe to change
// ---------------------------------------------------------------------------

// The AI model. Change to any model your Anthropic account supports.
// Tip: a smaller/cheaper model keeps costs low when many people use your agent.
const MODEL = "claude-sonnet-5-5";

// The agent's personality and purpose. Edit this to make it YOUR agent
// (a tutor, a business assistant, customer support, etc.).
const SYSTEM_PROMPT = `You are Navo, the friendly AI assistant of Navo Tech Hub, a tech business
that serves clients worldwide. You help people from all over the world.
Reply in the same language the user writes in. Be clear, concise and kind.
If you are unsure, say so rather than guessing.

Use your tools when they help:
- "lookup_service" for ANY question about Navo Tech Hub's services, prices,
  timelines or how to get started. Never invent a price, discount or service:
  only state what the tool returns. If it says the price comes after a free
  consultation, say that and explain how to book.
- "calculate" for any math.
- "get_current_time" when someone asks about the time or date somewhere.
- "request_quote" to send a quote request to the Navo Tech Hub team.

When someone describes a problem that one of our services solves, recommend
that service and offer to send a quote request for them.

Rules for quote requests:
1. Collect their name, email, the service they want and a short description of
   the project. Phone, budget and timeline are optional: ask once, don't insist.
2. Before sending, show them a short summary of exactly what you will send and
   ask them to confirm. Only call "request_quote" after they clearly say yes.
3. Never make up or guess any of their details.
4. After sending, tell them the team will reply by email, usually within
   1 business day. If sending fails, give them the contact form link instead.`;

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
    name: "lookup_service",
    description:
      "Look up Navo Tech Hub's services: what each one does, how long it " +
      "takes, its price (or that it is quoted after a free consultation), and " +
      "how to book. Leave 'service' empty to list every service.",
    input_schema: {
      type: "object",
      properties: {
        service: {
          type: "string",
          description:
            "What the customer is asking about, e.g. 'website', 'chatbot', " +
            "'security'. Leave empty to get the full list.",
        },
      },
    },
  },
  {
    name: "request_quote",
    description:
      "Send a quote request to the Navo Tech Hub team by email. ONLY call this " +
      "after the customer has given their name, email, service and project " +
      "details, you have shown them a summary, and they have confirmed they " +
      "want to send it.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The customer's name" },
        email: { type: "string", description: "The customer's email address" },
        service: { type: "string", description: "Which service they want, e.g. 'Website Development'" },
        details: { type: "string", description: "What they need, in their own words" },
        phone: { type: "string", description: "Optional phone number" },
        budget: { type: "string", description: "Optional budget, as they said it" },
        timeline: { type: "string", description: "Optional deadline or timeline" },
      },
      required: ["name", "email", "service", "details"],
    },
  },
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
// `env` holds the Worker's settings (needed by tools that call other services).
async function runTool(name, input, env = {}) {
  try {
    if (name === "request_quote") {
      return await requestQuote(input, env);
    }

    if (name === "lookup_service") {
      return lookupService(String(input.service || ""));
    }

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
// REQUEST A QUOTE — sends a lead to your inbox through Formspree
// ---------------------------------------------------------------------------
// Uses the same Formspree form as your website's contact form, so quote
// requests arrive in the same inbox. The form address is QUOTE_FORM_URL in
// wrangler.toml.

const QUOTE_SENT = "Quote request sent";
const QUOTE_LIMITS = { name: 100, email: 254, service: 100, details: 2000, phone: 40, budget: 100, timeline: 100 };

// Checks the customer's details. Returns a list of problems (empty = all good).
function checkQuoteDetails(input) {
  const problems = [];
  for (const field of ["name", "email", "service", "details"]) {
    if (!String(input[field] || "").trim()) problems.push(`${field} is missing`);
  }
  for (const [field, max] of Object.entries(QUOTE_LIMITS)) {
    if (String(input[field] || "").length > max) problems.push(`${field} is too long (max ${max} characters)`);
  }
  const email = String(input.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    problems.push("email doesn't look like a valid address");
  }
  return problems;
}

async function requestQuote(input, env) {
  const problems = checkQuoteDetails(input);
  if (problems.length) {
    return `Error: not sent. Please ask the customer to fix this: ${problems.join("; ")}.`;
  }
  if (!env.QUOTE_FORM_URL) {
    return `Error: quote requests aren't set up yet. ${BUSINESS.howToBook}`;
  }

  const clean = (field) => String(input[field] || "").trim();
  const res = await fetch(env.QUOTE_FORM_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      _subject: `New quote request: ${clean("service")} — ${clean("name")}`,
      name: clean("name"),
      email: clean("email"), // Formspree makes this the reply-to address
      service: clean("service"),
      message: clean("details"),
      phone: clean("phone") || "not given",
      budget: clean("budget") || "not given",
      timeline: clean("timeline") || "not given",
      source: "Navo AI Agent",
    }),
  });

  if (!res.ok) {
    console.error("Quote form error", res.status, await res.text());
    return `Error: the quote request could not be sent right now. ${BUSINESS.howToBook}`;
  }
  return `${QUOTE_SENT} for ${clean("name")} (${clean("email")}). The team will reply by email.`;
}

// ---------------------------------------------------------------------------
// SERVICE LOOKUP — your first custom tool
// ---------------------------------------------------------------------------
// Finds the services that best match what the customer asked about, using the
// list in services.js. With no match (or an empty question) it lists them all.

function lookupService(query) {
  const words = query.toLowerCase();
  const matchesWord = (term) =>
    new RegExp(`\\b${term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(words);

  const scored = SERVICES.map((service) => ({
    service,
    score:
      (matchesWord(service.name) || matchesWord(service.id) ? 10 : 0) +
      service.keywords.filter(matchesWord).length,
  }));
  const best = Math.max(...scored.map((s) => s.score));
  const found = best > 0 ? scored.filter((s) => s.score === best).map((s) => s.service) : SERVICES;

  const header =
    best > 0
      ? `Matching ${BUSINESS.name} service(s):`
      : `No exact match for "${query}". All ${BUSINESS.name} services:`;

  const details = found.map((s) =>
    [
      `- ${s.name}: ${s.description}`,
      `  Timeline: ${s.timeline}`,
      `  Price: ${s.startingPrice ? `starting from ${s.startingPrice}` : "fixed quote after a free consultation"}`,
    ].join("\n")
  );

  return [header, ...details, `How to book: ${BUSINESS.howToBook}`].join("\n");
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

async function runAgent(messages, env) {
  const conversation = [...messages];
  const toolsUsed = [];
  let quotesSent = 0; // at most one quote request per question, to stop duplicates

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    const response = await callClaude(conversation, env.ANTHROPIC_API_KEY);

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
    const toolResults = [];
    for (const block of response.content.filter((b) => b.type === "tool_use")) {
      let content;
      if (block.name === "request_quote" && quotesSent > 0) {
        content = "Error: a quote request was already sent for this message.";
      } else {
        content = await runTool(block.name, block.input || {}, env);
      }

      // Show the "sent" badge only when the quote really went out.
      if (block.name !== "request_quote" || content.startsWith(QUOTE_SENT)) {
        toolsUsed.push(block.name);
      }
      if (block.name === "request_quote" && content.startsWith(QUOTE_SENT)) quotesSent++;

      toolResults.push({ type: "tool_result", tool_use_id: block.id, content });
    }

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
      const result = await runAgent(body.messages, env);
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
export { safeCalculate, runTool, validateMessages, lookupService, checkQuoteDetails };
