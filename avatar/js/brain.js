// =========================================================================
// Navo — the brain: decides what to say
// =========================================================================
// 1. If the AI agent is connected (workerUrl in ai-agent/js/config.js), the
//    question goes to Claude through your Cloudflare Worker. Your API key
//    stays in the Worker, never in this page.
// 2. If not (or if it fails), Navo answers with built-in skills:
//    greetings, jokes, time and date, math, your business answers from
//    js/config.js, and questions about the book it just read.
//
// Public API (window.Brain):
//   respond(question, { book }) -> Promise<{ reply, mood, source }>
//   moodOf(text)                -> a mood for the face
//   connected                   -> true when the AI agent is set up

(function () {
  const MAX_HISTORY = 20;       // the Worker accepts up to 20 messages
  const MAX_CHARS = 3900;       // ...each under 4000 characters
  const BOOK_CONTEXT = 2800;    // how much of the book we send with a question
  const workerUrl = ((window.AGENT_CONFIG && window.AGENT_CONFIG.workerUrl) || "").trim();
  let history = [];

  // ---- Mood from words ------------------------------------------------------
  const MOODS = [
    ["surprised", /\b(wow|whoa|amazing|really\?|incredible|no way|surprise|unbelievable)\b|!{2,}/i],
    ["sad", /\b(sad|sorry|unfortunately|bad news|lost|cry|died|tired|can't help|unable|not able|error)\b|😢|😞/i],
    ["happy", /\b(great|awesome|love|thanks|thank you|glad|happy|hello|hi|hey|welcome|fun|haha|lol|joke|congrat|nice|perfect|excellent)\b|😊|😄|🎉|👋/i],
    ["thinking", /\b(think|maybe|perhaps|depends|hmm|let me see|consider|why|how come)\b|🤔/i],
  ];
  function moodOf(text) {
    for (const [mood, re] of MOODS) if (re.test(text)) return mood;
    return "neutral";
  }

  // ---- Built-in skills --------------------------------------------------------
  const JOKES = [
    "Why did the robot go on holiday? It needed to recharge its batteries! 🔋",
    "I told my computer a joke about UDP. I'm not sure it got it. 😄",
    "Why was the book so good at maths? It had lots of problems to work through! 📚",
    "What do you call a robot that always takes the long way? R2-Detour! 🤖",
    "Why did the web developer leave the restaurant? Because of the table layout! 😂",
  ];
  let jokeIndex = Math.floor(Math.random() * JOKES.length);

  // Tiny safe calculator: + - * / ^ % and brackets only. No eval().
  function calculate(expr) {
    const tokens = expr.replace(/×/g, "*").replace(/÷/g, "/").match(/\d+(?:\.\d+)?|[-+*/^%()]/g);
    if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "").replace(/×/g, "*").replace(/÷/g, "/")) return null;
    let i = 0;
    const peek = () => tokens[i];
    const next = () => tokens[i++];
    function primary() {
      const t = next();
      if (t === "(") { const v = add(); if (next() !== ")") throw 0; return v; }
      if (t === "-") return -primary();
      if (t === "+") return primary();
      const n = parseFloat(t);
      if (Number.isNaN(n)) throw 0;
      return n;
    }
    function power() { const b = primary(); return peek() === "^" ? (next(), Math.pow(b, power())) : b; }
    function mul() {
      let v = power();
      while (["*", "/", "%"].includes(peek())) {
        const op = next(), r = power();
        v = op === "*" ? v * r : op === "/" ? v / r : v % r;
      }
      return v;
    }
    function add() {
      let v = mul();
      while (["+", "-"].includes(peek())) { const op = next(), r = mul(); v = op === "+" ? v + r : v - r; }
      return v;
    }
    try {
      const v = add();
      if (i !== tokens.length || !Number.isFinite(v)) return null;
      return Math.round(v * 1e10) / 1e10;
    } catch { return null; }
  }

  function words(text) {
    return (text.toLowerCase().match(/[a-z0-9']+/g) || []).filter((w) => w.length > 2 && !STOP.has(w));
  }
  const STOP = new Set("the and for are was were you your what who how why when where which does did this that with from about into have has had can could would should will tell me story book text read its it's they them their there then than but not".split(" "));

  function sentences(text) {
    return (text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || []).map((s) => s.trim()).filter(Boolean);
  }

  // Answers about the book: a summary, its length, or the best-matching sentence.
  function bookAnswer(q, book) {
    if (!book) return null;
    const s = sentences(book);
    const lower = q.toLowerCase();
    if (/(about|summar|main idea|gist|overview)/.test(lower)) {
      return `Here's the gist of what I read: ${s.slice(0, 2).join(" ")}${s.length > 2 ? " …and it goes on from there." : ""}`;
    }
    if (/(how long|how many words|length)/.test(lower)) {
      const n = (book.match(/\S+/g) || []).length;
      return `It's ${n} words long, in ${s.length} sentences. That's about ${Math.max(1, Math.round(n / 150))} minute(s) of reading aloud.`;
    }
    if (/(how does it end|ending|last line|end of)/.test(lower)) {
      return `It ends like this: “${s[s.length - 1]}”`;
    }
    const qWords = words(q);
    if (!qWords.length) return null;
    let best = null, bestScore = 0;
    for (const sent of s) {
      const sw = new Set(words(sent));
      const stem = (w) => w.replace(/'s$/, "").slice(0, 4);
      // an exact word counts 1, a similar word (built / build) counts 0.6
      const score = qWords.reduce((sum, w) => sum + (sw.has(w) ? 1 : [...sw].some((x) => stem(x) === stem(w)) ? 0.6 : 0), 0);
      if (score > bestScore) { best = sent; bestScore = score; }
    }
    return bestScore > 0 ? `From what I read: “${best}”` : null;
  }

  function businessAnswer(q) {
    const cfg = window.SITE_CONFIG;
    if (!cfg || !Array.isArray(cfg.knowledge)) return null;
    const lower = q.toLowerCase();
    let best = null, bestHits = 0;
    for (const item of cfg.knowledge) {
      const hits = item.keywords.filter((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)).length;
      if (hits > bestHits) { best = item; bestHits = hits; }
    }
    return best ? best.answer : null;
  }

  function localAnswer(q, ctx) {
    const lower = q.toLowerCase().trim();
    const name = (window.SITE_CONFIG && window.SITE_CONFIG.businessName) || "Navo Tech Hub";

    if (/^(hi|hello|hey|yo|good (morning|afternoon|evening)|greetings)\b/.test(lower)) {
      return { reply: "Hello there! 👋 Lovely to meet you. What would you like to talk about?", action: "wave" };
    }
    if (/(your name|who are you|what are you)/.test(lower)) {
      return { reply: `I'm Navo, the hovering, book-loving robot from ${name}! 🤖 I can talk, listen, read books aloud and answer questions.`, action: "wave" };
    }
    if (/(how are you|how's it going|how do you feel)/.test(lower)) {
      return { reply: "I'm feeling great, thanks for asking! My batteries are full and I'm ready to help. 😊" };
    }
    if (/(what can you do|help me|your skills|what do you do)/.test(lower)) {
      return { reply: "I can speak my answers out loud, listen when you press the microphone, read any text or book you give me, and answer questions about it. I also know about our services, can tell jokes, the time, and do maths. Try me! 😊" };
    }
    if (/\bjoke|make me laugh|funny\b/.test(lower)) {
      jokeIndex = (jokeIndex + 1) % JOKES.length;
      return { reply: JOKES[jokeIndex], mood: "happy" };
    }
    if (/\b(time is it|the time|current time)\b/.test(lower)) {
      return { reply: `It's ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} where you are. 🕒` };
    }
    if (/\b(date|day is it|today)\b/.test(lower) && !ctx.book) {
      return { reply: `Today is ${new Date().toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })}. 📅` };
    }
    const mathPart = lower.replace(/^(what('s| is)|calculate|compute|solve|how much is)\s*/, "").replace(/[?=]+$/, "").trim();
    if (/\d/.test(mathPart) && /^[\d\s.+\-*/^%()×÷]+$/.test(mathPart)) {
      const v = calculate(mathPart);
      if (v !== null) return { reply: `${mathPart} = ${v} 🧮` };
    }
    if (/\b(thank|thanks|cheers)\b/.test(lower)) return { reply: "You're very welcome! 😊 Anything else?" };
    if (/\b(bye|goodbye|see you|good night)\b/.test(lower)) return { reply: "Goodbye! 👋 Come back any time.", action: "wave" };

    const fromBook = bookAnswer(q, ctx.book);
    if (fromBook) return { reply: fromBook, mood: "thinking" };

    const biz = businessAnswer(q);
    if (biz) return { reply: biz };

    if (/\b(read|book|story)\b/.test(lower)) {
      return { reply: "I'd love to read to you! 📚 Open the Read tab, paste some text or pick a sample story, and press Read aloud." };
    }
    return {
      reply: workerUrl
        ? "Hmm, I couldn't reach my AI brain just now. 🤔 Please try again in a moment."
        : "Hmm, I'm not sure about that one yet. 🤔 My full AI brain isn't connected on this page, but I can tell jokes, do maths, read books and answer questions about our services.",
      mood: "thinking",
    };
  }

  // ---- The AI agent (Claude through your Worker) --------------------------
  async function askWorker(question, ctx) {
    let content = question;
    if (ctx.book) {
      const excerpt = ctx.book.slice(0, BOOK_CONTEXT);
      content = `I asked you to read this text aloud:\n"""\n${excerpt}${ctx.book.length > BOOK_CONTEXT ? "\n[…the rest is cut off]" : ""}\n"""\nKeep your answer short and friendly, because it will be spoken aloud.\n\nMy question: ${question}`;
    } else {
      content = `${question}\n\n(Keep your answer short and friendly: it will be spoken aloud by an animated robot.)`;
    }
    history.push({ role: "user", content: content.slice(0, MAX_CHARS) });
    history = history.slice(-MAX_HISTORY);
    while (history.length && history[0].role !== "user") history.shift();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(workerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.reply !== "string") throw new Error(data.error || "No reply");
      history.push({ role: "assistant", content: data.reply.slice(0, MAX_CHARS) || "…" });
      return data.reply;
    } catch (err) {
      history.pop(); // drop the unanswered question
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function respond(question, ctx = {}) {
    // Fast, exact skills stay local even when the AI is connected.
    const local = localAnswer(question, ctx);
    const instant = /^(\d|[\d\s.+\-*/^%()×÷]+ =)/.test(local.reply) || /🧮|🕒|📅/.test(local.reply);
    if (workerUrl && !instant) {
      try {
        const reply = await askWorker(question, ctx);
        return { reply, mood: moodOf(reply), source: "ai", action: /^(hi|hello|hey)\b/i.test(question) ? "wave" : null };
      } catch (err) {
        console.warn("AI agent unavailable, using built-in answers.", err);
      }
    }
    return { reply: local.reply, mood: local.mood || moodOf(local.reply), source: "local", action: local.action || null };
  }

  window.Brain = { respond, moodOf, calculate, sentences, connected: Boolean(workerUrl) };
})();
