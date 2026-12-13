/* ==================================================================
   AI chat assistant
   ------------------------------------------------------------------
   • If config.aiEndpoint is set, questions go to real AI (Claude)
     through your Cloudflare Worker (see worker/ai-worker.js).
   • Otherwise, or if the AI is unreachable, it uses the built-in
     answers from config.js, so the chat always works.
   You normally don't need to edit this file.
   ================================================================== */
(function () {
  "use strict";
  var config = window.SITE_CONFIG || {};

  var launcher = document.querySelector(".chat-launcher");
  var panel = document.getElementById("chat-panel");
  if (!launcher || !panel) return;

  var messagesEl = panel.querySelector(".chat-messages");
  var suggestionsEl = panel.querySelector(".chat-suggestions");
  var form = panel.querySelector(".chat-input");
  var input = form.querySelector("input");
  var closeBtn = panel.querySelector(".chat-close");

  var history = [];      // conversation sent to the AI
  var started = false;
  var busy = false;

  // ---------- Opening & closing ----------
  function openChat() {
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    if (!started) {
      started = true;
      addMessage("bot", config.chatWelcome || "Hi! How can I help?");
      renderSuggestions();
    }
    input.focus();
  }
  function closeChat() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }

  launcher.addEventListener("click", function () { panel.hidden ? openChat() : closeChat(); });
  closeBtn.addEventListener("click", closeChat);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) closeChat(); });
  document.querySelectorAll("[data-open-chat]").forEach(function (btn) { btn.addEventListener("click", openChat); });

  // ---------- Showing messages ----------
  function addMessage(who, text) {
    var bubble = document.createElement("div");
    bubble.className = "bubble " + (who === "user" ? "bubble-user" : "bubble-bot");
    bubble.textContent = text;          // textContent keeps the page safe from injected HTML
    messagesEl.appendChild(bubble);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return bubble;
  }

  function showTyping() {
    var el = document.createElement("div");
    el.className = "bubble bubble-bot typing";
    el.setAttribute("aria-label", "Assistant is typing");
    el.innerHTML = "<span></span><span></span><span></span>";
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  function renderSuggestions() {
    suggestionsEl.innerHTML = "";
    (config.chatSuggestions || []).forEach(function (text) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.addEventListener("click", function () { send(text); });
      suggestionsEl.appendChild(b);
    });
  }

  // ---------- Built-in (offline) answers ----------
  function localAnswer(question) {
    var q = " " + question.toLowerCase().replace(/[^a-z0-9\s]/g, " ") + " ";
    var best = null;
    var bestScore = 0;
    (config.knowledge || []).forEach(function (item) {
      var score = 0;
      item.keywords.forEach(function (kw) {
        // Whole-word match, longer keywords count more
        if (q.indexOf(" " + kw.toLowerCase() + " ") !== -1 ||
            q.indexOf(" " + kw.toLowerCase() + "s ") !== -1) {
          score += kw.split(" ").length + 1;
        }
      });
      if (score > bestScore) { bestScore = score; best = item; }
    });
    return best ? best.answer : (config.fallbackAnswer || "Please use the contact form and our team will help.");
  }

  // ---------- Real AI (through your Cloudflare Worker) ----------
  function aiAnswer() {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 30000);
    return fetch(config.aiEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-11) }),   // last few messages (odd number, so it starts with the visitor)
      signal: controller.signal
    })
      .then(function (res) {
        if (!res.ok) throw new Error("AI request failed: " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || typeof data.reply !== "string" || !data.reply.trim()) throw new Error("Empty reply");
        return data.reply;
      })
      .finally(function () { clearTimeout(timer); });
  }

  // ---------- Sending a message ----------
  function send(text) {
    text = (text || "").trim();
    if (!text || busy) return;
    busy = true;
    suggestionsEl.innerHTML = "";
    addMessage("user", text);
    history.push({ role: "user", content: text });
    input.value = "";

    var typing = showTyping();
    var answerPromise = config.aiEndpoint
      ? aiAnswer().catch(function (err) {
          console.warn("AI unavailable, using built-in answers.", err);
          return localAnswer(text);
        })
      : new Promise(function (resolve) {
          // Small delay so the reply feels natural
          setTimeout(function () { resolve(localAnswer(text)); }, 500);
        });

    answerPromise.then(function (reply) {
      typing.remove();
      addMessage("bot", reply);
      history.push({ role: "assistant", content: reply });
      busy = false;
      input.focus();
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    send(input.value);
  });

  // Make the answer function available to the automated tests
  window.__navoChat = { localAnswer: localAnswer };
})();
