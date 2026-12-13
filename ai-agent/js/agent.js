// =========================================================================
// Navo AI Agent — the web page logic (runs in the visitor's browser)
// =========================================================================
// It keeps the conversation, sends it to your Worker, and shows the reply.
// The API key is NEVER here — it lives safely in the Worker.

(function () {
  const chat = document.getElementById("chat");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("message");
  const sendBtn = document.getElementById("send");
  const newChatBtn = document.getElementById("new-chat");
  const welcome = document.getElementById("welcome");

  const MAX_HISTORY = 20; // matches the Worker's limit
  const TOOL_LABELS = {
    lookup_service: "📋 Checked our services",
    request_quote: "📨 Quote request sent to Navo Tech Hub",
    check_availability: "📅 Checked free times",
    book_consultation: "✅ Consultation booked",
    consultation_request: "📅 Consultation request sent",
    calculate: "🧮 Used calculator",
    get_current_time: "🕒 Checked the time",
  };

  // The conversation so far: [{ role: "user" | "assistant", content: "..." }]
  let history = [];
  let busy = false;

  // ---- Showing messages -------------------------------------------------
  // We use textContent (never innerHTML) so nobody can inject code into the page.
  function addMessage(role, text, toolsUsed) {
    if (welcome) welcome.hidden = true;

    const row = document.createElement("div");
    row.className = `msg msg-${role}`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;
    row.appendChild(bubble);

    const uniqueTools = [...new Set(toolsUsed || [])];
    if (uniqueTools.length) {
      const tools = document.createElement("div");
      tools.className = "tools";
      tools.textContent = uniqueTools.map((t) => TOOL_LABELS[t] || `🔧 ${t}`).join(" · ");
      row.appendChild(tools);
    }

    chat.appendChild(row);
    chat.scrollTop = chat.scrollHeight;
    return row;
  }

  function showThinking() {
    const row = document.createElement("div");
    row.className = "msg msg-assistant";
    row.innerHTML = '<div class="bubble thinking"><span></span><span></span><span></span></div>';
    row.setAttribute("aria-label", "Navo is thinking");
    chat.appendChild(row);
    chat.scrollTop = chat.scrollHeight;
    return row;
  }

  function setBusy(state) {
    busy = state;
    sendBtn.disabled = state;
    input.disabled = state;
    if (!state) input.focus();
  }

  // ---- Talking to the Worker ---------------------------------------------
  async function askAgent(messages) {
    const url = (window.AGENT_CONFIG && window.AGENT_CONFIG.workerUrl) || "";
    if (!url) {
      return {
        reply:
          "I'm not connected yet! 🔌 The site owner needs to deploy the Worker " +
          "and paste its address into js/config.js (see README.md, step 3).",
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;

    addMessage("user", text);
    history.push({ role: "user", content: text });
    history = history.slice(-MAX_HISTORY);
    // The conversation must start with a user message.
    while (history.length && history[0].role !== "user") history.shift();

    input.value = "";
    autoGrow();
    setBusy(true);
    const thinking = showThinking();

    try {
      const { reply, toolsUsed } = await askAgent(history);
      thinking.remove();
      addMessage("assistant", reply, toolsUsed);
      history.push({ role: "assistant", content: reply });
    } catch (err) {
      thinking.remove();
      addMessage("error", err.message || "Network error. Please try again.");
      history.pop(); // drop the unanswered question so the user can retry
    } finally {
      setBusy(false);
    }
  }

  // ---- Wiring up the page ------------------------------------------------
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    send(input.value);
  });

  // Enter sends, Shift+Enter makes a new line.
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input.value);
    }
  });

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  }
  input.addEventListener("input", autoGrow);

  document.querySelectorAll(".suggestion").forEach((btn) => {
    btn.addEventListener("click", () => send(btn.textContent));
  });

  newChatBtn.addEventListener("click", () => {
    history = [];
    chat.querySelectorAll(".msg").forEach((m) => m.remove());
    if (welcome) welcome.hidden = false;
    input.focus();
  });
})();
