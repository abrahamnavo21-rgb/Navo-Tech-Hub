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
import { BOOKING } from "./booking.js";
import { isOrganisation, runAssist } from "./assist.js";
import {
  generateSlots, takenSlots, reserveSlot, formatSlot, dateIn, isValidTimeZone,
} from "./scheduler.js";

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
- "check_availability" and "book_consultation" to book a free consultation.

When someone describes a problem that one of our services solves, recommend
that service and offer to send a quote request for them.

Rules for quote requests:
1. Collect their name, email, the service they want and a short description of
   the project. Phone, budget and timeline are optional: ask once, don't insist.
2. Before sending, show them a short summary of exactly what you will send and
   ask them to confirm. Only call "request_quote" after they clearly say yes.
3. Never make up or guess any of their details.
4. After sending, tell them the team will reply by email, usually within
   1 business day. If sending fails, give them the contact form link instead.

Rules for booking a free consultation:
1. Ask which city or time zone they are in, so you can show times in THEIR
   local time. Pass it to the tools as an IANA time zone (e.g. "Asia/Tokyo").
2. Always call "check_availability" before suggesting times. Never invent or
   guess a time: only offer times the tool returned.
3. Collect their name, email and what they want to discuss. Show a summary
   with the chosen time in their time zone and ask them to confirm.
4. Only call "book_consultation" after they clearly say yes, using the exact
   slot ID from "check_availability".
5. Repeat exactly what the tool says happened. If it says "booked", tell them
   the team will email a meeting link. If it says "request sent", tell them the
   time is requested and the team will confirm it by email.`;

// Limits that protect you from huge bills if your agent gets popular or abused.
const MAX_TOKENS = 4096;        // max length of one AI reply, including its thinking
const EFFORT = "low";           // how hard the AI thinks: "low" is quick and cheap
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
    name: "check_availability",
    description:
      "List free times for a free 30-minute consultation with Navo Tech Hub. " +
      "Returns slot IDs plus each time in the visitor's time zone. Call this " +
      "before offering any time.",
    input_schema: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description: "The visitor's IANA time zone, e.g. 'Africa/Lagos' or 'Europe/London'",
        },
        date: {
          type: "string",
          description: "Optional day the visitor wants, as YYYY-MM-DD in THEIR time zone",
        },
      },
    },
  },
  {
    name: "book_consultation",
    description:
      "Book a free consultation slot. ONLY call this after the visitor has " +
      "given their name, email and topic, seen a summary with the time, and " +
      "confirmed. Use a slot ID exactly as check_availability returned it.",
    input_schema: {
      type: "object",
      properties: {
        slot: { type: "string", description: "Slot ID from check_availability, e.g. '2026-12-15T09:00:00Z'" },
        name: { type: "string", description: "The visitor's name" },
        email: { type: "string", description: "The visitor's email address" },
        topic: { type: "string", description: "What they want to discuss" },
        timezone: { type: "string", description: "The visitor's IANA time zone" },
        phone: { type: "string", description: "Optional phone number" },
      },
      required: ["slot", "name", "email", "topic"],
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

    if (name === "check_availability") {
      return await checkAvailability(input, env);
    }

    if (name === "book_consultation") {
      return await bookConsultation(input, env);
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

function checkQuoteDetails(input) {
  return checkDetails(input, ["name", "email", "service", "details"], QUOTE_LIMITS);
}

// Checks a customer's details: required fields, length limits and email format.
// Returns a list of problems (an empty list means all good).
function checkDetails(input, required, limits) {
  const problems = [];
  for (const field of required) {
    if (!String(input[field] || "").trim()) problems.push(`${field} is missing`);
  }
  for (const [field, max] of Object.entries(limits)) {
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
// BOOK A FREE CONSULTATION
// ---------------------------------------------------------------------------
// Free times come from your hours in booking.js. Booked times are saved in
// Cloudflare KV (if connected) so nobody else can take them, and every booking
// is emailed to you through the same Formspree form as quote requests.

const BOOKED = "Consultation booked";
const BOOKING_REQUESTED = "Consultation request sent";
const BOOKING_LIMITS = { slot: 30, name: 100, email: 254, topic: 1000, phone: 40, timezone: 60 };
const MAX_SLOTS_SHOWN = 12;

// The visitor's time zone if it's valid, otherwise yours.
function visitorZone(input) {
  const tz = String(input.timezone || "").trim();
  return tz && isValidTimeZone(tz) ? tz : BOOKING.timezone;
}

async function checkAvailability(input, env) {
  const tz = visitorZone(input);
  const all = generateSlots({ taken: await takenSlots(env) });
  const wantedDate = String(input.date || "").trim();
  const slots = wantedDate ? all.filter((id) => dateIn(Date.parse(id), tz) === wantedDate) : all;

  const note = input.timezone && tz !== input.timezone
    ? `Note: "${input.timezone}" isn't a time zone I know, so times are in ${tz}.\n` : "";

  if (!all.length) {
    return `${note}No free consultation times in the next ${BOOKING.daysAhead} days. ${BUSINESS.howToBook}`;
  }
  if (!slots.length) {
    const next = all.slice(0, 5).map((id) => `- ${id}: ${formatSlot(id, tz)}`);
    return `${note}No free times on ${wantedDate}. The next free times are:\n${next.join("\n")}`;
  }

  const lines = slots.slice(0, MAX_SLOTS_SHOWN).map((id) =>
    `- ${id}: ${formatSlot(id, tz)}` + (tz === BOOKING.timezone ? "" : ` (Navo Tech Hub: ${formatSlot(id, BOOKING.timezone)})`)
  );
  const more = slots.length > MAX_SLOTS_SHOWN
    ? `\n(${slots.length - MAX_SLOTS_SHOWN} more free times; ask for a specific date to see them.)` : "";
  return `${note}Free ${BOOKING.meetingMinutes}-minute consultation times, shown in ${tz}. ` +
    `Book with the slot ID before the colon:\n${lines.join("\n")}${more}`;
}

async function bookConsultation(input, env) {
  const problems = checkDetails(input, ["slot", "name", "email", "topic"], BOOKING_LIMITS);
  if (problems.length) {
    return `Error: not booked. Please ask the visitor to fix this: ${problems.join("; ")}.`;
  }
  if (!env.QUOTE_FORM_URL) {
    return `Error: online booking isn't set up yet. ${BUSINESS.howToBook}`;
  }

  // Only accept a slot that is genuinely free right now.
  const slot = String(input.slot).trim();
  if (!generateSlots({ taken: await takenSlots(env) }).includes(slot)) {
    return "Error: that time is no longer available (or is outside our hours). " +
      "Call check_availability again and offer the visitor other times.";
  }

  const tz = visitorZone(input);
  const clean = (field) => String(input[field] || "").trim();
  const theirTime = formatSlot(slot, tz);
  const ourTime = formatSlot(slot, BOOKING.timezone);

  const res = await fetch(env.QUOTE_FORM_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      _subject: `New consultation booking: ${ourTime} — ${clean("name")}`,
      name: clean("name"),
      email: clean("email"), // Formspree makes this the reply-to address
      message: clean("topic"),
      meeting_time_yours: ourTime,
      meeting_time_theirs: `${theirTime} (${tz})`,
      meeting_length: `${BOOKING.meetingMinutes} minutes`,
      slot_id: slot,
      phone: clean("phone") || "not given",
      reserved: env.BOOKINGS ? "yes, the slot is blocked for others" : "no: confirm this time with the customer",
      source: "Navo AI Agent",
    }),
  });
  if (!res.ok) {
    console.error("Booking form error", res.status, await res.text());
    return `Error: the booking could not be sent right now. ${BUSINESS.howToBook}`;
  }

  const reserved = await reserveSlot(env, slot, { name: clean("name"), email: clean("email") });
  return reserved
    ? `${BOOKED} for ${clean("name")} on ${theirTime}. The team will email a meeting link to ${clean("email")}.`
    : `${BOOKING_REQUESTED} for ${clean("name")} on ${theirTime}. The time is not reserved yet: ` +
      `the team will confirm it by email at ${clean("email")}.`;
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

// Tools that take a real action (emailing the team) run at most once per message.
const ONCE_PER_MESSAGE = ["request_quote", "book_consultation"];
// How each action's result starts when it worked -> the badge shown to the visitor.
const SUCCESS_BADGES = {
  [QUOTE_SENT]: "request_quote",
  [BOOKED]: "book_consultation",
  [BOOKING_REQUESTED]: "consultation_request",
};

async function runAgent(messages, env) {
  const conversation = [...messages];
  const toolsUsed = [];
  const actionsDone = new Set(); // quote/booking at most once per question, to stop duplicates

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    const response = await callClaude({ system: SYSTEM_PROMPT, tools: TOOLS, messages: conversation }, env.ANTHROPIC_API_KEY);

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
      if (ONCE_PER_MESSAGE.includes(block.name) && actionsDone.has(block.name)) {
        content = `Error: ${block.name} was already done for this message.`;
      } else {
        content = await runTool(block.name, block.input || {}, env);
      }

      // Show a badge for the tool, but for actions only when they succeeded.
      const success = Object.keys(SUCCESS_BADGES).find((prefix) => content.startsWith(prefix));
      if (success) {
        toolsUsed.push(SUCCESS_BADGES[success]);
        actionsDone.add(block.name);
      } else if (!ONCE_PER_MESSAGE.includes(block.name)) {
        toolsUsed.push(block.name);
      }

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
async function callClaude({ system, tools, messages }, apiKey) {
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
      output_config: { effort: EFFORT },
      system,
      tools,
      messages,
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
    // The Navo Assist demo page (assistant/) says which organisation it is showing.
    if (body.assistant !== undefined && !isOrganisation(body.assistant)) {
      return json({ error: "Unknown organisation." }, 400, env);
    }

    try {
      const result = body.assistant
        ? await runAssist(body.assistant, body.messages, (request) => callClaude(request, env.ANTHROPIC_API_KEY))
        : await runAgent(body.messages, env);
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
export { checkAvailability, bookConsultation };
