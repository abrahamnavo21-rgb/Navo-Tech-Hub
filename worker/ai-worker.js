/* ==================================================================
   Navo Tech Hub – AI chat connector (Cloudflare Worker)
   ------------------------------------------------------------------
   WHY THIS EXISTS: your Claude API key is a secret. If it were put
   in the website itself, anyone could copy it and spend your money.
   This small program runs on Cloudflare (free plan) and holds the
   key safely. The website sends questions here, and this program
   asks Claude and sends the answer back.

   SETUP: see "Step 6" in GUIDE.md. In short:
     1. Create a Worker in the Cloudflare dashboard and paste this file.
     2. Add a secret named ANTHROPIC_API_KEY (Settings → Variables).
     3. Put the Worker's URL in js/config.js → aiEndpoint.
   Optional: to allow other website addresses (e.g. your own domain),
   add a variable named ALLOWED_ORIGIN, with addresses separated by commas.

   This uses plain fetch() because the Cloudflare dashboard editor
   cannot install npm packages.
   ================================================================== */

// The AI model. claude-opus-5-5 gives the best answers.
// To lower costs, you can switch to "claude-haiku-5-5".
const MODEL = "claude-opus-5-5";

// Instructions that shape how the assistant behaves. Edit freely.
const SYSTEM_PROMPT = `You are the friendly website assistant for Navo Tech Hub, a technology company that helps businesses with:
- AI Automation (chatbots, smart email replies, automated workflows)
- Website Development (fast, mobile-friendly business websites)
- Data & Analytics (dashboards and reports)
- Cloud Solutions (email, files and tools in the cloud, backups)
- IT Support & Security
- AI Training workshops for teams

How we work: free consultation, then a clear fixed-price plan and quote, then we build, launch and keep supporting the client. Simple websites and chatbots usually take 1-3 weeks.

Rules:
- Answer in plain, friendly English in 2-4 short sentences. No markdown headings or tables.
- Never invent prices, guarantees, client names or facts that are not listed above. For pricing, explain that every project gets a free consultation and a fixed quote.
- When a visitor seems interested, invite them to use the contact form on the page.
- If a question is unrelated to technology or the business, politely steer back to how Navo Tech Hub can help.`;

// Websites allowed to use this assistant (used when ALLOWED_ORIGIN isn't set)
const DEFAULT_ALLOWED_ORIGIN = "https://abrahamnavo21-rgb.github.io";

const MAX_MESSAGES = 12;
const MAX_CHARS = 1000;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGIN).split(",").map((s) => s.trim()).filter(Boolean);
    const originOk = allowed.length === 0 || allowed.includes(origin);

    const cors = {
      "Access-Control-Allow-Origin": originOk && origin ? origin : allowed[0] || "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);
    if (!originOk) return json({ error: "Origin not allowed" }, 403);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "Server is missing ANTHROPIC_API_KEY" }, 500);

    // ---- Read and clean up the conversation from the website ----
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    let messages = Array.isArray(body && body.messages) ? body.messages : [];
    messages = messages
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    // The conversation must start and end with a visitor message
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (!messages.length || messages[messages.length - 1].role !== "user") {
      return json({ error: "Last message must be from the user" }, 400);
    }

    // ---- Ask Claude ----
    let apiRes;
    try {
      apiRes = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2026-10-21",
          // Lets the API retry on a backup model if the main one declines a request
          "anthropic-beta": "server-side-fallback-2026-07-01",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1024,
          system: SYSTEM_PROMPT,
          output_config: { effort: "low" },   // short chat answers: quick and inexpensive
          fallbacks: "default",
          messages,
        }),
      });
    } catch {
      return json({ error: "Could not reach the AI service" }, 502);
    }

    if (!apiRes.ok) {
      // Log details for you (visible in the Cloudflare dashboard), but keep them private
      console.log("Claude API error", apiRes.status, await apiRes.text());
      return json({ error: "AI service error" }, 502);
    }

    const data = await apiRes.json();
    if (data.stop_reason === "refusal") {
      return json({ reply: "Sorry, I can't help with that. Please use the contact form and our team will get back to you." });
    }
    const reply = (data.content || [])
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();

    return json({ reply: reply || "Sorry, I didn't catch that. Could you rephrase your question?" });
  },
};
