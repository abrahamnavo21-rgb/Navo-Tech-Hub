// =========================================================================
// NAVO ASSIST: THE DEMO BRAIN
// =========================================================================
// Understands a message, answers it, or walks the person through a task.
// It knows nothing about the page, so every channel (web, WhatsApp, SMS,
// voice) uses this same brain. It works offline: no AI key, no cost.
//
//   const bot = new AssistBrain(ASSIST_DATA.school);
//   bot.start();         -> { text, options }
//   bot.send("Fees");    -> { text, options, record?, masked? }
//
// "record" is what staff receive. "masked" means the person typed a PIN.

(function (root) {
  root.AssistDates = {
    day: (d) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
    addDays: (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; },
    // The Monday that comes `weeks` weeks after this week's.
    nextMonday: (d, weeks) => root.AssistDates.addDays(d, 7 * weeks - ((d.getDay() + 6) % 7)),
  };

  // ---------- Safety: checked first, in every sector and at every step ----------
  const SELF_HARM = /\b(suicid\w*|kill (myself|himself|herself|themselves)|end my life|want to die|self[- ]?harm|hurt(ing)? myself)\b/i;
  const ABUSE = /\b(rape[ds]?|sexual(ly)? (abus|assault)\w*|abus(ed|ing|es)|beat(s|ing)? (me|her|him) at home|touched me)\b/i;
  const EMERGENCY = new RegExp([
    "(can ?no?t|can'?t|cannot|not|trouble|difficulty|struggling to|stopped) breath\\w*", "chest pains?", "unconscious", "passed out", "collapsed",
    "(won'?t|not|can'?t) wak(e|ing)", "seizures?", "convuls\\w*", "bleeding (a lot|heavily|badly|won'?t stop)", "heavy bleeding", "(won'?t|not) stop(ping)? bleeding",
    "poison(ed|ing)?", "overdose", "snake ?bite", "bitten by a snake", "stroke", "chok(ing|ed)", "emergency", "in labou?r", "drown(ed|ing)",
  ].map((s) => `\\b${s}\\b`).join("|"), "i");

  function urgent(text) {
    if (SELF_HARM.test(text)) return ["Urgent: self-harm", "I'm really sorry you're going through this. You deserve help right now, and you don't have to face it alone.\n\nIf anyone is in danger, call your local emergency number or go to the nearest hospital now. Please also stay with someone you trust."];
    if (ABUSE.test(text)) return ["Urgent: safety concern", "I'm sorry this is happening. It is not your fault.\n\nIf anyone is in danger now, call the police or your local emergency number. Please tell an adult or someone you trust. You can also ask to talk to staff here."];
    if (EMERGENCY.test(text)) return ["Urgent: possible emergency", "This may be an emergency. Please don't wait for a reply here.\n\nCall your local emergency number or go to the nearest emergency department now. Stay with the person and ask someone nearby to help."];
    return null;
  }

  const clean = (t) => t.toLowerCase().replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
  const digits = (t) => t.replace(/\D/g, "");

  class AssistBrain {
    constructor(org, now) {
      this.org = org;
      this.now = now || (() => new Date());
      this.booked = new Set();
      this.start();
    }

    start() {
      this.flow = null;
      this.student = null; // set after ID and PIN are checked
      this.tries = 0;
      return this.reply(this.org.welcome, this.org.menu);
    }

    reply(text, options = [], extra = {}) {
      this.options = options;
      return { text, options, ...extra };
    }

    send(raw) {
      const text = String(raw).replace(/[’`]/g, "'").trim().slice(0, 500);
      const alarm = urgent(text);
      if (alarm) {
        this.flow = null;
        return this.reply(alarm[1], ["Talk to staff", "Menu"], { urgent: true, record: { title: alarm[0], urgent: true, fields: { Message: text } } });
      }
      const t = clean(text);
      if (/^(menu|main menu|start|restart|home|0)$/.test(t)) { this.flow = null; return this.reply("What would you like to do?", this.org.menu); }
      if (/^(cancel|stop|quit|exit)$/.test(t)) { const was = this.flow; this.flow = null; return this.reply(was ? "Cancelled. Nothing was sent. What would you like to do?" : "What would you like to do?", this.org.menu); }
      if (this.flow) return this.step(text);

      // A tapped choice, a menu number ("2"), or a question in the person's own words.
      const name = this.pick(text, this.options) || this.pick(text, Object.keys(this.org.intents)) || this.match(t);
      if (name === "Menu") return this.reply("What would you like to do?", this.org.menu);
      if (name) return this.open(name, text);
      if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t)) return this.reply(this.org.welcome, this.org.menu);
      if (/\b(thanks?|thank you|bye|ok|okay)\b/.test(t)) return this.reply("You're welcome! Is there anything else?", ["Menu"]);
      return this.reply("I'm not sure about that one, and I don't want to guess. I can pass your question to our staff, or show what I can help with.", ["Talk to staff", "Menu"]);
    }

    // ---------- Real AI (optional, see app.js) ----------
    // True for a question in the person's own words. Taps, numbers, commands,
    // emergencies and everything typed during a task stay in this file.
    isQuestion(raw) {
      const text = String(raw).replace(/[’`]/g, "'").trim(), t = clean(text);
      return !this.flow && !urgent(text) && !/^(\d+|menu|main menu|start|restart|home|cancel|stop|quit|exit)$/.test(t)
        && !this.pick(text, this.options) && !this.pick(text, Object.keys(this.org.intents));
    }

    // Shows what the AI answered, or starts the task it chose.
    fromAI(raw, { reply, task, urgent: alarm }) {
      if (alarm) return this.reply(reply, ["Talk to staff", "Menu"], { urgent: true, record: { title: "Urgent: possible emergency", urgent: true, fields: { Message: raw } } });
      if (task && Object.hasOwn(this.org.intents, task)) {
        const next = this.open(task, raw);
        return reply ? { ...next, text: `${reply}\n\n${next.text}` } : next;
      }
      return this.reply(reply, ["Talk to staff", "Menu"]);
    }

    // "2" or the words of one of the choices.
    pick(text, options) {
      const t = clean(text);
      if (/^\d+$/.test(t)) return (this.options === options || this.flow) && options[+t - 1] || null;
      return options.find((o) => clean(o) === t) || null;
    }

    match(t) {
      let best = null, top = 0;
      for (const [name, intent] of Object.entries(this.org.intents)) {
        let score = 0;
        for (const w of intent.words) if (` ${t} `.includes(` ${w} `)) score += w.split(" ").length;
        score *= intent.weight || 1;
        if (score > top) { top = score; best = name; }
      }
      return best;
    }

    open(name, text) {
      const intent = this.org.intents[name];
      if (!intent.flow) return this.reply(intent.answer(this.now()), [...(intent.options || []), "Menu"]);
      const flow = this.org.flows[intent.flow];
      const steps = [...(flow.steps || [])];
      if (flow.signIn && !this.student) steps.unshift({ key: "ID", signIn: true, ask: "To protect the student's privacy, I need to check who you are. What is the student ID?" }, { key: "PIN", signIn: true, secret: true, ask: "And the 4-digit parent PIN?" });
      this.flow = { ...flow, steps, data: {} };
      // Use what the first message already told us ("fees for grade 5").
      for (const s of steps) { const v = s.from && s.from(text); if (v) this.flow.data[s.key] = v; }
      return this.ask(flow.intro);
    }

    // Asks the next open question, or finishes.
    ask(before, extra = {}) {
      const f = this.flow, lead = before ? before + "\n\n" : "";
      const s = f.steps.find((x) => !(x.key in f.data));
      f.now = s || null;
      if (s) {
        const options = s.options ? s.options(f.data, this) : [];
        if (s.options && !options.length) { delete f.data.Day; return this.ask("That day is full. Please choose another.", extra); }
        return this.reply(lead + s.ask, options, extra);
      }
      const { ID, PIN, ...data } = f.data;
      f.result = f.fill ? f.fill(data, this) : data;
      if (!f.title || (f.signIn && !(f.fill))) { this.flow = null; return this.reply(lead + f.done(f.result, this), [...(f.next || []), "Menu"], f.signIn ? { ...extra, private: true } : extra); }
      // Anything that reaches staff is confirmed first.
      f.confirm = true;
      return this.reply(`${lead}Please check:\n${Object.entries(f.result).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nShall I send it?`, ["Yes, send it", "Start again", "Cancel"], extra);
    }

    step(text) {
      const f = this.flow;
      if (f.confirm) {
        const c = this.pick(text, this.options) || (/^(yes|y|yeah|ok|okay|send)\b/i.test(text) ? "Yes, send it" : /^no\b/i.test(text) ? "Cancel" : null);
        if (c === "Cancel") return this.send("cancel");
        if (c === "Start again") { f.confirm = false; f.data = {}; return this.ask(); }
        if (!c) return this.reply("Please answer yes to send it, or cancel.", this.options);
        this.flow = null;
        return this.reply(f.done(f.result, this), [...(f.next || []), "Menu"], { record: { title: f.title, fields: f.result } });
      }

      const s = f.now;
      if (s.signIn) return this.signIn(s, text);
      if (s.options) {
        const v = this.pick(text, this.options) || (s.from && s.from(text));
        if (!v) return this.reply("Please choose one of these, or type Menu to go back.", this.options);
        f.data[s.key] = v;
      } else {
        const problem = s.check(text);
        if (problem) return this.reply(problem);
        f.data[s.key] = text;
      }
      return this.ask();
    }

    signIn(s, text) {
      const f = this.flow;
      if (this.tries >= 3) { this.flow = null; return this.reply("For safety, sign-in is locked in this chat. Please contact the school office.", ["Talk to staff", "Menu"], { masked: !!s.secret }); }
      if (!s.secret) {
        if (!digits(text)) return this.reply("Please type the student ID, for example SCS-104.");
        f.data.ID = digits(text);
        return this.ask();
      }
      const student = Object.hasOwn(this.org.students, f.data.ID) && this.org.students[f.data.ID];
      if (!student || student.pin !== digits(text)) {
        // The same answer for a wrong ID or PIN, so nobody can guess IDs.
        this.tries++;
        delete f.data.ID;
        if (this.tries >= 3) { this.flow = null; return this.reply("That ID and PIN don't match. For safety, sign-in is now locked in this chat. Please contact the school office.", ["Talk to staff", "Menu"], { masked: true }); }
        return this.ask("That ID and PIN don't match. Let's try again.", { masked: true });
      }
      this.student = student;
      this.tries = 0;
      f.data.PIN = "ok";
      return this.ask(null, { masked: true });
    }
  }

  // ---------- Plain text for SMS ----------
  // Emoji and curly punctuation make texts cost more, so they are removed.
  const NOT_SMS = /[\p{Extended_Pictographic}\u200d\ufe0f]/gu;
  AssistBrain.toSms = (reply) => {
    const body = reply.text.replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/\n{2,}/g, "\n").replace(NOT_SMS, "").trim();
    return body + (reply.options.length ? "\n" + reply.options.map((o, i) => `${i + 1}. ${o.replace(NOT_SMS, "")}`).join("\n") : "");
  };
  // One text holds 160 characters, or 153 each when several are joined. Letters
  // outside the basic SMS alphabet (such as ê or Arabic) cut that to 70 and 67.
  const BASIC = /^[\x20-\x5f\x61-\x7e\n£¥èéùìòÇØøÅåÆæßÉÄÖÑÜ§¿¡äöñüà]*$/;
  AssistBrain.smsParts = (text) => {
    const [one, joined] = BASIC.test(text) ? [160, 153] : [70, 67];
    return text.length <= one ? 1 : Math.ceil(text.length / joined);
  };

  root.AssistBrain = AssistBrain;
})(typeof window !== "undefined" ? window : globalThis);
