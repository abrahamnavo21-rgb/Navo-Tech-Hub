// =========================================================================
// NAVO ASSIST: THE DEMO PAGE
// =========================================================================
// Shows one conversation in four ways (web, WhatsApp, SMS, voice) and puts
// finished requests in the staff inbox. Nothing is saved.
//
// Real AI: when ai-agent/js/config.js has a workerUrl, questions in people's own
// words go to Claude. Taps and step-by-step tasks always run here, so IDs, PINs
// and application details are never sent. If the AI fails, the ready-made
// answer is used.

(function () {
  const $ = (id) => document.getElementById(id);
  const DATA = window.ASSIST_DATA, Brain = window.AssistBrain;
  const CHANNELS = {
    web: { label: "Web chat", note: "A light web page. Works in any phone browser.", place: "Type a message" },
    whatsapp: { label: "WhatsApp", note: "Preview of the same chat on WhatsApp.", place: "Message" },
    sms: { label: "SMS", note: "Preview for basic phones. Reply with a number or words.", place: "Text message" },
    voice: { label: "Voice", note: "Tap the microphone and speak. Answers are read aloud.", place: "Or type here" },
  };

  const store = {}; // one conversation per organisation, so switching keeps it
  let org = null, channel = "web", inbox = [], listening = null, busy = false;
  const AI_URL = (window.AGENT_CONFIG && window.AGENT_CONFIG.workerUrl) || "";

  // Build elements with textContent, so typed text can never become code.
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- Tabs ----------
  function radios(box, name, items, onPick) {
    items.forEach(([value, label], i) => {
      const l = el("label"), r = el("input");
      r.type = "radio"; r.name = name; r.value = value; r.checked = i === 0;
      r.addEventListener("change", () => onPick(value));
      l.append(r, el("span", "", label));
      box.append(l);
    });
  }

  // ---------- Conversation ----------
  function chooseOrg(id) {
    org = DATA[id];
    if (!store[id]) { const bot = new Brain(org); store[id] = { bot, log: [{ who: "bot", ...bot.start() }], history: [] }; }
    $("org-name").textContent = org.name;
    $("org-icon").textContent = org.icon;
    $("hint").textContent = org.hint || "";
    $("hint").hidden = !org.hint;
    $("try").replaceChildren(...org.tryThis.map((q) => { const b = el("button", "", q); b.type = "button"; b.onclick = () => { if (busy) return; store[org.id].bot.send("menu"); send(q); $("phone").scrollIntoView({ block: "nearest" }); }; return b; }));
    quiet();
    draw();
  }

  async function askAI(chat, id, text) {
    const messages = [...chat.history.slice(-10), { role: "user", content: text }];
    const res = await fetch(AI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assistant: id, messages }),
      signal: AbortSignal.timeout(25000),
    });
    const data = await res.json();
    if (!res.ok || typeof data.reply !== "string" || !(data.reply || data.task)) throw new Error(data.error || "No answer");
    return data;
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    const chat = store[org.id], from = org, via = CHANNELS[channel].label;
    let reply, failed = false;
    if (AI_URL && chat.bot.isQuestion(text)) {
      busy = true;
      chat.log.push({ who: "me", text }, { who: "bot", text: "Writing…", options: [] });
      draw();
      try { reply = chat.bot.fromAI(text, await askAI(chat, from.id, text)); }
      catch (err) { console.warn("Navo Assist AI:", err.message); failed = true; reply = chat.bot.send(text); }
      busy = false;
      chat.log.pop();
      chat.log.push({ who: "bot", ...reply });
      if (store[from.id] !== chat) return; // restarted while waiting
    } else {
      reply = chat.bot.send(text);
      chat.log.push({ who: "me", text: reply.masked ? "••••" : text }, { who: "bot", ...reply });
    }
    // What the AI may see of this chat later: public answers only.
    if (!chat.bot.flow && !reply.record && !reply.masked && !reply.private) chat.history.push({ role: "user", content: text }, { role: "assistant", content: reply.text });
    if (reply.record) {
      inbox.unshift({ ...reply.record, org: from, time: new Date(), via });
      drawInbox();
    }
    if (org !== from) return; // they moved to another organisation; the answer waits there
    draw();
    if (failed) $("channel-note").textContent = "The AI can't be reached right now, so this is a ready-made answer.";
    if (channel === "voice") speak(reply);
  }

  function draw() {
    const { log } = store[org.id], chat = $("chat"), sms = channel === "sms";
    $("phone").dataset.channel = channel;
    $("channel-note").textContent = CHANNELS[channel].note;
    $("message").placeholder = CHANNELS[channel].place;
    $("mic").hidden = channel !== "voice";
    chat.replaceChildren(...log.map((m, i) => {
      const row = el("div", `row ${m.who}${m.urgent ? " urgent" : ""}`);
      const text = sms && m.who === "bot" ? Brain.toSms(m) : m.text;
      row.append(el("div", "say", text));
      if (sms && m.who === "bot") { const n = Brain.smsParts(text); row.append(el("div", "meta", `${text.length} characters, ${n} SMS`)); }
      if (!sms && i === log.length - 1 && m.options.length) {
        const box = el("div", "choices");
        m.options.forEach((o) => { const b = el("button", "", o); b.type = "button"; b.onclick = () => { send(o); $("message").focus({ preventScroll: true }); }; box.append(b); });
        row.append(box);
      }
      return row;
    }));
    // Show the newest message from its first line, even when it is long.
    const last = chat.lastElementChild;
    chat.scrollTop = Math.min(chat.scrollHeight, last.offsetTop - 70);
  }

  // ---------- Staff inbox ----------
  function drawInbox() {
    const open = inbox.filter((r) => !r.done).length;
    $("inbox-count").textContent = open;
    $("jump").textContent = open ? `See staff inbox (${open} new)` : "See staff inbox";
    $("inbox-empty").hidden = inbox.length > 0;
    $("inbox").replaceChildren(...inbox.map((r) => {
      const li = el("li", (r.urgent ? "urgent " : "") + (r.done ? "done" : ""));
      li.append(el("h3", "", r.title));
      li.append(el("p", "from", `${r.org.name}, by ${r.via}, ${r.time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`));
      const dl = el("dl");
      Object.entries(r.fields).forEach(([k, v]) => dl.append(el("dt", "", k), el("dd", "", v)));
      const b = el("button", "", r.done ? "Reopen" : "Mark as done");
      b.type = "button";
      b.onclick = () => { r.done = !r.done; drawInbox(); };
      li.append(dl, b);
      return li;
    }));
  }

  // ---------- Voice ----------
  const synth = window.speechSynthesis, Listen = window.SpeechRecognition || window.webkitSpeechRecognition;
  function quiet() { if (synth) synth.cancel(); if (listening) listening.abort(); }
  function speak(reply) {
    if (!synth) return;
    synth.cancel();
    const choices = reply.options.length ? ". You can say: " + reply.options.join(", ") : "";
    const u = new SpeechSynthesisUtterance((reply.text + choices).replace(/US\$(\d+)/g, "$1 US dollars").replace(/\n+/g, ". "));
    u.lang = "en-GB";
    synth.speak(u);
  }
  function listen() {
    if (listening) return listening.stop();
    if (!Listen) { $("channel-note").textContent = "This browser can't listen. Type instead, or try Chrome. Answers are still read aloud."; return; }
    if (synth) synth.cancel();
    const r = (listening = new Listen());
    r.lang = "en-GB";
    r.onresult = (e) => send(e.results[0][0].transcript);
    r.onerror = (e) => { if (e.error !== "aborted") $("channel-note").textContent = e.error === "not-allowed" ? "Allow the microphone in your browser, then tap again." : "I didn't hear that. Tap the microphone and try again."; };
    r.onend = () => { listening = null; $("mic").classList.remove("on"); $("mic").setAttribute("aria-label", "Speak"); };
    $("mic").classList.add("on");
    $("mic").setAttribute("aria-label", "Stop listening");
    r.start();
  }

  // ---------- Start ----------
  radios($("orgs"), "org", Object.values(DATA).map((o) => [o.id, `${o.icon} ${o.label}`]), chooseOrg);
  radios($("channels"), "channel", Object.entries(CHANNELS).map(([k, c]) => [k, c.label]), (c) => { quiet(); channel = c; draw(); });
  $("composer").addEventListener("submit", (e) => { e.preventDefault(); if (busy) return; send($("message").value); $("message").value = ""; });
  $("mic").addEventListener("click", listen);
  $("restart").addEventListener("click", () => { quiet(); delete store[org.id]; chooseOrg(org.id); });
  $("how").textContent = AI_URL
    ? "Questions you type are answered by AI, which can make mistakes. Choices and forms are ready-made. Please don't type real personal details."
    : "Answers are ready-made. Nothing you type is saved.";
  chooseOrg("school");
  drawInbox();
})();
