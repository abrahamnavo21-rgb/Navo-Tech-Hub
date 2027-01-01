/* The screens of Navo Farm. Advice is in guide.js, decision rules in triage.js. */
(function () {
  const G = window.FARM_GUIDE, T = window.FarmTriage, V = window.FarmVision, S = window.FarmStore;
  const main = document.getElementById("main");
  const topic = (id) => G.topics.find((t) => t.id === id);
  const DAY = 864e5;
  const COUNTIES = ["Bomi", "Bong", "Gbarpolu", "Grand Bassa", "Grand Cape Mount", "Grand Gedeh", "Grand Kru", "Lofa", "Margibi", "Maryland", "Montserrado", "Nimba", "River Cess", "River Gee", "Sinoe", "Outside Liberia"];
  let info = null, trust = null, now = null; // now = the check on screen

  // ---------- small helpers ----------
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat(9).filter((k) => k != null && k !== false));
    return e;
  }
  function svg(body) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 100 100");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = body; // only fixed drawings from this file
    return s;
  }
  const DRAW = {
    cassava: `<path d="M50 6v30" stroke="#2f8f3f" stroke-width="9" stroke-linecap="round"/><g fill="#8a4b2a"><path d="M50 30c12 2 13 30 8 46-3 10-5 16-8 20-3-4-5-10-8-20-5-16-4-44 8-46Z"/><path d="M48 32c6 8-4 34-16 44-8 7-15 10-20 10 0-5 2-12 7-21 8-14 21-36 29-33Z"/><path d="M52 32c-6 8 4 34 16 44 8 7 15 10 20 10 0-5-2-12-7-21-8-14-21-36-29-33Z"/></g><path d="M45 56h9M46 70h8M24 64l7 5M76 64l-7 5" stroke="#e8c9a8" stroke-width="3" stroke-linecap="round"/>`,
    maize: `<ellipse cx="50" cy="42" rx="17" ry="36" fill="#f4b81f"/><path d="M50 8v68M40 14v58M60 14v58M34 30h32M33 44h34M34 58h32" stroke="#c98a00" stroke-width="2.5"/><path d="M50 95C20 88 22 55 28 44c4 22 12 34 22 51ZM50 95c30-7 28-40 22-51-4 22-12 34-22 51Z" fill="#2f8f3f"/>`,
    tomato: `<circle cx="50" cy="57" r="35" fill="#d33a22"/><path d="M50 34 34 22l11 1 5-15 5 15 11-1Z" fill="#2f8f3f"/>`,
    rice: `<path d="M38 96C40 60 44 34 72 14" stroke="#2f8f3f" stroke-width="5" fill="none"/><g fill="#d9a514">${[[72, 14, 40], [60, 20, 20], [72, 30, 70], [52, 32, 10], [64, 44, 75], [45, 46, 5], [57, 58, 75]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="11" transform="rotate(${r} ${x} ${y})"/>`).join("")}</g>`,
    any: `<path d="M12 52 50 18l38 34" fill="none" stroke="#0d4a2b" stroke-width="8"/><path d="M22 52v36h56V52L50 27Z" fill="#8fd16a"/><path d="M42 88V62h16v26" fill="#a3381a"/>`,
    likely: `<circle cx="42" cy="42" r="28" fill="none" stroke="#0d4a2b" stroke-width="9"/><path d="m63 63 27 27" stroke="#0d4a2b" stroke-width="12" stroke-linecap="round"/>`,
    possible: `<circle cx="42" cy="42" r="28" fill="#fff" stroke="#10241a" stroke-width="9"/><path d="m63 63 27 27" stroke="#10241a" stroke-width="12" stroke-linecap="round"/><path d="M34 38c0-11 17-11 17 0 0 6-8 6-8 12" fill="none" stroke="#10241a" stroke-width="5" stroke-linecap="round"/><circle cx="43" cy="58" r="3.5"/>`,
    no_problem: `<path d="m16 54 24 24 44-52" fill="none" stroke="#0d4a2b" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`,
    unsure: `<path d="M50 6 96 90H4Z" fill="#f4b81f" stroke="#10241a" stroke-width="5" stroke-linejoin="round"/><path d="M38 46c0-16 24-16 24 0 0 9-12 9-12 20" fill="none" stroke="#10241a" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="79" r="5"/>`,
    stop: `<circle cx="50" cy="50" r="42" fill="none" stroke="#a3381a" stroke-width="10"/><path d="m22 22 56 56" stroke="#a3381a" stroke-width="10"/>`,
  };
  const ul = (items) => h("ul", {}, items.map((t) => h("li", {}, t)));
  const btn = (text, onclick, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick }, text);
  const go = (to, text, cls = "") => h("a", { class: "btn " + cls, href: to }, text);
  const back = (to, text) => h("a", { class: "back", href: to }, "← " + text);
  const date = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const tenths = (good, n) => `${Math.floor(10 * good / n)} of every 10`;
  function show(title, ...kids) {
    if (window.speechSynthesis) speechSynthesis.cancel();
    document.title = title + " | Navo Farm";
    main.replaceChildren(...kids.flat(9).filter(Boolean));
    const tab = location.hash.split("/")[1] || "";
    const mine = { check: "check", result: "check", guide: "guide", topic: "guide", records: "records", record: "records", officer: "records", trust: "trust", trial: "trust" }[tab];
    document.querySelectorAll("nav a").forEach((a) => a.hash === "#/" + mine ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  }

  function listen(text) {
    if (!("speechSynthesis" in window)) return null;
    const b = btn("🔊 Listen", () => {
      if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
      const u = new SpeechSynthesisUtterance(typeof text === "function" ? text() : text);
      u.lang = "en"; u.rate = .85;
      u.onstart = () => { b.textContent = "■ Stop"; };
      u.onend = u.onerror = () => { b.textContent = "🔊 Listen"; };
      speechSynthesis.speak(u);
    });
    return b;
  }

  // ---------- is this crop tested here? ----------
  const state = (crop) => (trust.crops[crop] || {}).status || "not_tested";
  const canCheck = (crop) => !!(G.crops[crop] || {}).photo && !info.off.includes(crop);
  const photoCrops = () => Object.keys(G.crops).filter(canCheck);
  const noPhoto = { rice: "We do not have enough rice photos from West Africa to do it safely." };
  // Problems that never earned a line: the photo check can only say "maybe" about them.
  function cannotName(crop) {
    const names = G.topics.filter((t) => t.crop === crop && info.lines[t.id] == null).map((t) => t.name.toLowerCase());
    return names.length ? `The photo check is not able to recognise ${names.join(", ")}. Look for ${names.length > 1 ? "these" : "this"} yourself with the guide.` : null;
  }
  const whyNot = (crop) => `No photo check for ${G.crops[crop].name.toLowerCase()}. ${noPhoto[crop] || "We tried it, but it was wrong too often, so we switched it off."} Look at the pages below, or ask an extension officer.`;
  const tested = (id) => { const c = trust.crops[id.split(".")[0]] || {}; return c.status === "passed" && (c.problems || []).includes(id); };
  function notTested(id) {
    if (tested(id)) return null;
    return h("div", { class: "warn" }, h("p", {}, h("strong", {}, `Not tested in ${trust.region} yet. `), "This app learned from photos taken in other countries. Your plants may look different. ", h("a", { href: "#/trust" }, "Can I trust it?")));
  }

  // ---------- home ----------
  async function home() {
    const checks = await S.all("checks").catch(() => []);
    const due = checks.filter((c) => c.again && c.again <= Date.now());
    show("Home",
      h("h1", {}, "What is wrong with your plant?"),
      go("#/check", "📷 Check a plant", "main big"),
      due.length ? h("div", { class: "warn" }, h("p", {}, h("strong", {}, "Time to look again")), h("ul", { class: "list" }, due.map(checkRow))) : null,
      go("#/guide", "📖 Farm guide"), go("#/records", "🌱 My farm"), go("#/officer", "☎ My extension officer"),
      h("p", { class: "small" }, "Free. Works without internet. Your photos stay on this phone. This app helps you look, but it can be wrong. ", h("a", { href: "#/trust" }, "See how often.")));
  }

  // ---------- check a plant ----------
  function check() {
    show("Check a plant", h("h1", {}, "Which plant is it?"),
      h("div", { class: "crops" }, Object.entries(G.crops).filter(([k]) => k !== "any").map(([k, c]) =>
        h("a", { class: "btn", href: canCheck(k) ? "#/check/" + k : "#/guide/" + k }, svg(DRAW[k]), c.name, canCheck(k) ? null : h("span", { class: "small" }, "Guide only")))),
      h("p", { class: "small" }, "Other plant? This app cannot check it from a photo. Ask an extension officer."));
  }

  function photoButtons(use) {
    const pick = (text, camera, cls) => {
      const input = h("input", { type: "file", accept: "image/*", capture: camera ? "environment" : null, class: "visually-hidden", tabindex: "-1", "aria-hidden": "true", onchange: () => { if (input.files[0]) use(input.files[0]); input.value = ""; } });
      return [btn(text, () => input.click(), cls), input];
    };
    return [pick("📷 Take a photo", true, "main big"), pick("Choose a photo on this phone", false)];
  }

  function checkCrop(crop) {
    const c = G.crops[crop];
    if (!canCheck(crop)) return check();
    if (state(crop) === "failed") {
      return show(c.name, back("#/check", "Choose another plant"), h("h1", {}, `Photo check is off for ${c.name.toLowerCase()}`),
        h("p", {}, `We tested it in ${trust.region} and it was wrong too often. Use the guide, or ask an extension officer.`),
        go("#/guide/" + crop, "Open the guide", "main"));
    }
    V.start(info).catch(() => {}); // warm up while the farmer takes the photo
    show("Check " + c.name, back("#/check", "Choose another plant"), h("h1", {}, `Photo of your ${c.name.toLowerCase()}`),
      ul(["Use ONE sick leaf. Hold it flat.", "Go close. The leaf should fill the picture.", "Stand so the light falls on the leaf. Keep the phone still."]),
      photoButtons((f) => run(f, crop)),
      cannotName(crop) ? h("div", { class: "warn" }, h("p", {}, cannotName(crop), " ", h("a", { href: "#/guide/" + crop }, "Open the guide"))) : null);
  }

  async function open(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try { img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  function small(img, size = 480) {
    const w = img.naturalWidth, hh = img.naturalHeight, side = Math.min(w, hh), c = document.createElement("canvas");
    c.width = c.height = Math.min(size, side);
    c.getContext("2d").drawImage(img, (w - side) / 2, (hh - side) / 2, side, side, 0, 0, c.width, c.width);
    return c.toDataURL("image/jpeg", .8);
  }
  async function examine(file, crop) {
    const img = await open(file), photo = small(img), seen = await V.look(img, info);
    const bad = T.photoProblem(seen.quality, info.photo);
    return { photo, result: bad ? { level: "retake", because: bad, guesses: [], score: 0 } : T.decide(seen.looks, crop, info) };
  }
  const why = (e) => e.message === "old-browser" ? "This phone's browser is too old for photo checks. Update Chrome, or use the guide."
    : e.name === "EncodingError" ? "This file is not a photo the phone can open. Try another one."
    : "The photo checker is not on this phone yet. Connect to the internet once, wait for \"Works without internet\" at the top, and try again.";

  async function run(file, crop) {
    show("Looking", h("p", { class: "busy", role: "status" }, "Looking at your photo…"));
    await new Promise((r) => setTimeout(r, 30)); // let the words appear first
    try {
      const { photo, result } = await examine(file, crop);
      now = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), crop, photo, result, first: result, answers: [], model: info.version };
      if (result.level !== "retake" && result.level !== "wrong_subject") await S.save("checks", now).catch(() => { now.unsaved = true; });
      location.hash = "#/result";
    } catch (e) {
      console.error(e);
      show("Problem", h("h1", {}, "I could not check this photo"), h("p", {}, why(e)), go("#/check/" + crop, "Try again", "main"), go("#/guide/" + crop, "Use the guide"));
    }
  }

  // ---------- the answer ----------
  function card(level, title, ...text) {
    const icon = { likely: "likely", possible: "possible", no_problem: "no_problem", unsure: "unsure" }[level] || "stop";
    return h("section", { class: "answer " + level, "data-level": level }, svg(DRAW[icon]), h("div", {}, h("h1", {}, title), text));
  }
  function record(id) { // how often it was right when it named this, in the Ghana test
    const t = (info.tests.problems || {})[id];
    if (!t || t.named < 10) return "We have few test photos of this problem.";
    return `With photos from Ghana it was right ${tenths(t.named_right, t.named)} times.` + (tested(id) ? "" : ` Nobody has measured it in ${trust.region}.`);
  }

  function result(c) {
    if (!c) return check();
    const r = c.result, name = G.crops[c.crop].name.toLowerCase(), first = r.guesses[0] && topic(r.guesses[0].name);
    const photo = h("img", { class: "photo", src: c.photo, alt: "Your photo" });
    const again = go("#/check/" + c.crop, "📷 Take another photo", r.level === "likely" || r.level === "no_problem" ? "" : "main");
    const parts = [];
    if (r.level === "retake") {
      const say = { dark: ["The photo is too dark", "Move into the light and try again."], bright: ["The photo is too bright", "Turn so the sun is behind you and try again."], blurry: ["The photo is not clear", "Hold the phone still, a little further away, and try again."] }[r.because];
      parts.push(card("retake", say[0], h("p", {}, say[1], " I will not guess from a bad photo.")), photo, again);
    } else if (r.level === "wrong_subject") {
      parts.push(card("wrong_subject", `I do not see a ${name} leaf`, h("p", {}, "I will not guess. Go close to one leaf so it fills the picture.")), photo, again, go("#/check", "It is a different plant"), ask(c));
    } else if (r.level === "no_problem") {
      parts.push(card("no_problem", "I see no problem in this photo", h("p", {}, "That does not mean the plant is healthy. Some sickness does not show on the leaf yet.")), photo, notTested(c.crop + ".healthy"),
        h("h2", {}, "Do this"), ul(G.healthy.act), remind(c), ask(c), again);
    } else if (r.level === "unsure") {
      const could = r.guesses.map((g) => topic(g.name)).filter(Boolean);
      const well = r.guesses.some((g) => g.name.endsWith(".healthy"));
      parts.push(card("unsure", "I am not sure", h("p", {}, r.because === "signs" ? "What you see on the plant does not match what I saw in the photo. Trust your eyes." : "Do not treat the plant from this photo. Do not spend money yet.")), photo,
        again, ask(c, true),
        could.length ? [h("h2", {}, "It could be one of these, or something else"), h("ul", { class: "list" }, could.map(topicRow))] : null,
        well ? h("p", {}, "The plant may also have no problem.") : null,
        notTested(c.crop + ".x"), remind(c));
    } else {
      const open = first.checks.some((_, i) => !c.answers[i]);
      // Until the field test is passed here, the app only says "may be".
      const passed = tested(first.id), called = first.name.replace(/^A /, "a ");
      parts.push(card(passed ? "likely" : "possible", (passed ? "This looks like " : "It may be ") + called, h("p", {}, (passed ? "It is a good guess, not a final answer. " : "This is only a guess from one photo. ") + record(first.id))), photo, notTested(first.id),
        h("h2", {}, open ? "First, look at the plant and answer" : "You said"),
        first.checks.map((q, i) => h("fieldset", {}, h("legend", {}, q), h("div", { class: "row" }, [["yes", "Yes"], ["no", "No"], ["unknown", "I don't know"]].map(([v, t]) =>
          h("button", { type: "button", class: "btn", "aria-pressed": String(c.answers[i] === v), onclick: () => answer(c, i, v) }, t))))),
        open ? null : [c.answers.includes("unknown") ? h("div", { class: "warn" }, h("p", {}, "You could not check every sign, so be careful.")) : null,
          passed ? null : h("div", { class: "never" }, h("p", {}, h("strong", {}, "Before you pull out plants or spend money, show an extension officer. "), "This app is not proven on farms here yet.")), advice(first), remind(c), ask(c)],
        again);
    }
    if (c.unsaved) parts.push(h("p", { class: "small" }, "This phone could not save the check. It may be full."));
    const say = () => [main.querySelector(".answer"), ...main.querySelectorAll(".warn, .advice")].map((e) => e.innerText).join(". ");
    parts.splice(2, 0, listen(say));
    show("Answer", parts);
  }
  function answer(c, i, v) {
    c.answers[i] = v;
    c.result = T.afterChecks(c.first, c.answers);
    S.save("checks", c).catch(() => {});
    const y = window.scrollY;
    result(c);
    if (c.result.level !== c.first.level || topic(c.first.guesses[0].name).checks.every((_, k) => c.answers[k])) main.querySelector(c.result.level === "unsure" ? "h1" : ".advice").scrollIntoView();
    else window.scrollTo(0, y);
  }

  function advice(t) {
    return h("div", { class: "advice" },
      h("h2", {}, "Do this now"), h("ol", {}, t.act.map((x) => h("li", {}, x))),
      h("div", { class: "never" }, h("h2", {}, "Do not"), ul(t.never || [])),
      h("h2", {}, "To stop it next time"), ul(t.prevent));
  }

  function remind(c) {
    const b = btn(c.again ? `⏰ Look again on ${date(c.again)}` : "⏰ Remind me to look again in 7 days", async () => {
      c.again = Date.now() + 7 * DAY;
      await S.save("checks", c).catch(() => {});
      b.textContent = `⏰ Look again on ${date(c.again)}. You will see it when you open the app.`;
    });
    return b;
  }

  function ask(c, strong) {
    const o = S.settings().officer || {}, r = c.result;
    const guess = r.guesses.map((g) => (topic(g.name) || { name: "no problem" }).name).join(" or ");
    const text = `Hello. I need help with my ${G.crops[c.crop].name}. Photo taken ${date(c.at)}. ${guess ? `The Navo Farm app says it may be ${guess}, but it can be wrong.` : "The Navo Farm app could not tell."}`;
    const share = async () => {
      try {
        const file = new File([await (await fetch(c.photo)).blob()], "plant.jpg", { type: "image/jpeg" });
        await navigator.share(navigator.canShare && navigator.canShare({ files: [file] }) ? { text, files: [file] } : { text });
      } catch (e) { if (e.name !== "AbortError") location.href = "sms:" + (o.phone || "") + "?body=" + encodeURIComponent(text); }
    };
    return h("div", {}, h("h2", {}, strong ? "Best: ask a person who knows" : "Ask a person"),
      o.phone ? go("tel:" + o.phone, `☎ Call ${o.name || "my officer"}`) : go("#/officer", "☎ Add your extension officer's number"),
      btn("✉ Send this photo to someone", share));
  }

  // ---------- guide ----------
  const topicRow = (t) => h("li", {}, h("a", { href: "#/topic/" + t.id }, h("div", {}, t.name, h("span", {}, t.look[0]))));
  const unread = () => G.REVIEW ? h("p", { class: "small" }, `Checked by ${G.REVIEW.by} on ${G.REVIEW.on}.`)
    : h("p", { class: "small" }, "This guide was written from public farm guides. An agronomist in Liberia has not checked it yet.");

  // Every word must be found. Better to say "not found" than to show the wrong page.
  const SKIP = new Set("a an the my is are on in of to and i do what how why it with for has have can this that plant plants leaf leaves crop farm got not".split(" "));
  function search(text) {
    const words = text.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !SKIP.has(w)).map((w) => w === "corn" ? "maize" : w.replace(/(ing|es|s)$/, ""));
    if (!words.length) return [];
    return G.topics.map((t) => {
      const title = (t.name + " " + t.crop).toLowerCase(), body = [t.words, ...t.look].join(" ").toLowerCase();
      return { t, n: words.every((w) => title.includes(w) || body.includes(w)) ? words.reduce((a, w) => a + (title.includes(w) ? 3 : 1), 0) : 0 };
    }).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => x.t);
  }

  function guide(crop) {
    if (crop && G.crops[crop]) {
      return show(G.crops[crop].name, back("#/guide", "Farm guide"), h("h1", {}, G.crops[crop].name),
        canCheck(crop) ? go("#/check/" + crop, "📷 Check with a photo", "main") : crop !== "any" ? h("div", { class: "warn" }, h("p", {}, whyNot(crop))) : null,
        h("ul", { class: "list" }, G.topics.filter((t) => t.crop === crop).map(topicRow)), unread());
    }
    const out = h("div", { "aria-live": "polite" });
    const box = h("input", { type: "search", placeholder: "yellow leaves, worm, spots", oninput: () => {
      const found = search(box.value);
      out.replaceChildren(...(box.value.trim().length < 2 ? [] : found.length ? [h("ul", { class: "list" }, found.map(topicRow))]
        : [h("div", { class: "warn" }, h("p", {}, h("strong", {}, "I do not have an answer for that. "), "Try one word, like \"yellow\", or ask your extension officer."))]));
    } });
    show("Farm guide", h("h1", {}, "Farm guide"), h("label", {}, "What do you see?", box), out,
      h("div", { class: "crops" }, Object.entries(G.crops).map(([k, c]) => h("a", { class: "btn", href: "#/guide/" + k }, svg(DRAW[k]), c.name))), unread());
  }

  function topicPage(id) {
    const t = topic(id);
    if (!t) return guide();
    const body = [t.urgent ? h("p", {}, h("strong", {}, "Act quickly. This can spread or cause big loss.")) : null,
      h("h2", {}, "What you see"), ul(t.look), t.mistaken ? h("div", { class: "warn" }, h("p", {}, h("strong", {}, "Easy to mix up. "), t.mistaken)) : null, advice(t)];
    show(t.name, back("#/guide/" + t.crop, G.crops[t.crop].name), h("h1", {}, t.name), listen(() => main.querySelector(".page").innerText), h("div", { class: "page" }, body),
      h("h2", {}, "Where this comes from"), h("ul", { class: "small" }, t.src.map((s) => h("li", {}, G.SRC[s][1] ? h("a", { href: G.SRC[s][1], rel: "noopener" }, G.SRC[s][0]) : G.SRC[s][0]))), unread());
  }

  // ---------- my farm ----------
  const SHORT = { likely: (c) => (tested(c.result.guesses[0].name) ? "Looks like: " : "May be: ") + topic(c.result.guesses[0].name).name, no_problem: () => "No problem seen", unsure: () => "Not sure" };
  const checkRow = (c) => h("li", {}, h("a", { href: "#/record/" + c.id }, h("img", { src: c.photo, alt: "" }), h("div", {}, `${G.crops[c.crop].name}, ${date(c.at)}`, h("span", {}, SHORT[c.result.level](c), c.again ? `. Look again ${date(c.again)}` : ""))));
  async function records() {
    const all = await S.all("checks").catch(() => null);
    show("My farm", h("h1", {}, "My farm"), !all ? h("p", {}, "This phone does not let the app save checks. Turn off private browsing.")
      : all.length ? h("ul", { class: "list" }, all.map(checkRow)) : h("p", {}, "No checks yet. When you check a plant, it is saved here, on this phone only."),
      go("#/check", "📷 Check a plant", "main"), go("#/officer", "☎ My extension officer"));
  }
  async function recordPage(id) {
    const c = (await S.all("checks")).find((x) => x.id === id);
    if (!c) return records();
    result(c);
    const note = h("textarea", { rows: "3", onchange: () => { c.note = note.value; S.save("checks", c); } }, c.note || "");
    main.prepend(back("#/records", "My farm"), h("p", { class: "small" }, "Checked on " + date(c.at)));
    main.append(h("label", {}, "My notes", note), btn("Delete this check", async () => { if (confirm("Delete this check and its photo?")) { await S.remove("checks", c.id); location.hash = "#/records"; } }, "danger"));
  }

  function officer() {
    const o = S.settings().officer || {};
    const name = h("input", { type: "text", value: o.name || "", autocomplete: "off" }), phone = h("input", { type: "tel", value: o.phone || "", autocomplete: "off" }), said = h("p", { role: "status" });
    show("My extension officer", back("#/records", "My farm"), h("h1", {}, "My extension officer"),
      h("p", {}, "Save the number of a person who knows crops. When the app is not sure, you can call them with one tap. If you have nobody, ask at the Ministry of Agriculture office in your county."),
      h("form", { onsubmit: (e) => { e.preventDefault(); S.set({ officer: { name: name.value.trim(), phone: phone.value.replace(/[^\d+]/g, "") } }); said.textContent = "Saved on this phone."; } },
        h("label", {}, "Name", name), h("label", {}, "Phone number", phone), h("button", { class: "btn main" }, "Save")), said);
  }

  // ---------- trust ----------
  function trustPage() {
    const t = info.tests, crops = photoCrops(), u = t.india_cassava;
    const label = { not_tested: "Not tested yet", passed: "Passed", failed: "Failed. Photo check is off" };
    const strangers = Object.entries(t.not_a_crop).filter(([k]) => crops.some((c) => k.endsWith(c))).reduce((a, [, x]) => [a[0] + x.photos, a[1] + x.wrongly_answered], [0, 0]);
    show("Can I trust it?", h("h1", {}, "Can I trust this app?"),
      h("p", {}, "Use it as a second pair of eyes. It is not an expert. It can be wrong."),
      h("h2", {}, `Tested in ${trust.region}?`),
      h("div", { class: "table" }, h("table", {}, h("tr", {}, h("th", {}, "Crop"), h("th", {}, "Field test")), crops.map((k) => {
        const c = trust.crops[k] || {};
        return h("tr", {}, h("td", {}, G.crops[k].name), h("td", {}, label[state(k)], c.photos ? h("div", { class: "small" }, `${c.photos} photos, ${c.farms} farms, ${c.on}. Right ${c.right} of ${c.told} times.`) : null));
      }))),
      h("p", { class: "small" }, `A crop passes only after experts check at least ${trust.rules.minPhotos} photos from ${trust.rules.minFarms} farms in ${trust.region}. If a crop fails, the app stops giving photo answers for it.`),
      h("h2", {}, "Test with photos from Ghana"),
      h("p", {}, "The app had never seen these photos before."),
      h("div", { class: "table" }, h("table", {}, h("tr", {}, h("th", {}, "Crop"), h("th", {}, "When it named a problem"), h("th", {}, "How often it said \"not sure\""), h("th", {}, "Sick, but it saw no problem")),
        crops.map((k) => { const r = t.ghana[k]; return h("tr", {}, h("td", {}, G.crops[k].name), h("td", {}, r.named ? `Right ${Math.round(100 * r.named_right / r.named)} in 100` : "It named none"), h("td", {}, `${Math.round(100 * r.unsure / r.photos)} in 100`), h("td", {}, `${r.sick_told_no_problem} of ${r.sick}`)); }))),
      crops.map((k) => cannotName(k) ? h("p", {}, h("strong", {}, G.crops[k].name + ": "), cannotName(k)) : null),
      info.off.length ? h("p", {}, `We also tried ${info.off.map((k) => G.crops[k].name.toLowerCase()).join(" and ")}. It was right only ${info.off.map((k) => Math.round(100 * t.ghana[k].right_when_named)).join(" and ")} in 100 times, so that photo check is switched off.`) : null,
      h("h2", {}, "Test in a country it never saw"),
      h("p", {}, `The app learned cassava from Ghana and Uganda. Then we gave it ${u.photos} cassava photos from India, where it had never been. It said "not sure" for ${Math.round(100 * u.unsure / u.photos)} in 100. `
        + (u.named ? `When it named a problem it was right ${Math.round(100 * u.named_right / u.named)} in 100 times. ` : "") + `${trust.region} is also new to the app. That is why it says "may be" until it passes a test here.`),
      h("h2", {}, "Photos that are not the crop"),
      h("p", {}, `We also showed it other leaves and objects, ${strangers[0]} tries. It wrongly gave an answer ${strangers[1]} times.`),
      h("h2", {}, "Your privacy"), h("p", {}, "Photos and notes stay on this phone. They leave only if you press send."),
      h("h2", {}, "For extension officers"), h("p", {}, "You can help test the app on real farms, together with a plant disease expert."), go("#/trial", "Open the field test"),
      h("p", { class: "small" }, `Model ${info.version}. Learned from CCMT (Ghana, Mensah and others 2023, CC BY 4.0) and the Makerere University cassava photos (Uganda). Tested with cassava photos from India (Divyanth and others 2021, CC BY 4.0).`));
  }

  // ---------- field test ----------
  async function trial() {
    const rows = await S.all("trials").catch(() => []), last = S.settings().trial || {};
    const mine = rows.filter((r) => r.model === info.version);
    const field = (label, el) => h("label", {}, label, el);
    const select = (items, chosen) => h("select", { required: true }, h("option", { value: "" }, "Choose"), items.map(([v, t]) => h("option", { value: v, selected: v === chosen }, t)));
    const expert = h("input", { type: "text", required: true, value: last.expert || "", autocomplete: "off" }), farm = h("input", { type: "text", required: true, value: last.farm || "", autocomplete: "off" });
    const county = select(COUNTIES.map((c) => [c, c]), last.county), method = select([["lab", "Laboratory test"], ["two_experts", "Two plant disease experts agree"], ["expert", "One plant disease expert, by eye"], ["officer", "Extension officer, by eye (practice)"]], last.method);
    const crop = select(photoCrops().map((k) => [k, G.crops[k].name]), last.crop), truth = h("select", { required: true });
    const fill = () => truth.replaceChildren(h("option", { value: "" }, "Choose"), ...(crop.value ? [...G.topics.filter((t) => t.crop === crop.value).map((t) => [t.id, t.name]), [crop.value + ".healthy", "Healthy plant"], [crop.value + ".something_else", "Something not in this list"]] : []).map(([v, t]) => h("option", { value: v }, t)));
    crop.addEventListener("change", fill); fill();
    const said = h("div", { "aria-live": "polite" }), form = h("form", { onsubmit: (e) => e.preventDefault() },
      field("Name of the person who decided what the plant has", expert), field("Farm code. Use the same code for the same farm", farm), field("County", county), field("How do you know the sickness?", method), field("Crop", crop), field("What does this plant really have?", truth));
    const use = async (file) => {
      if (!form.reportValidity()) return;
      said.replaceChildren(h("p", { class: "busy" }, "Looking…"));
      try {
        const { photo, result: r } = await examine(file, crop.value);
        const row = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), model: info.version, expert: expert.value.trim(), farm: county.value + "/" + farm.value.trim().toLowerCase(), county: county.value, method: method.value, crop: crop.value, truth: truth.value, level: r.level, guess: (r.guesses[0] || {}).name || null, score: r.score, photo };
        await S.save("trials", row);
        S.set({ trial: { expert: row.expert, farm: farm.value.trim(), county: row.county, method: row.method, crop: row.crop } });
        const nm = (id) => (topic(id) || { name: "no problem" }).name;
        const text = { likely: "The app said: " + nm(row.guess), no_problem: "The app said: no problem", unsure: "The app said: not sure", wrong_subject: "The app said: this is not the crop", retake: "The app asked for a better photo" }[row.level];
        await trial();
        main.querySelector("[data-said]").replaceChildren(h("div", { class: "warn" }, h("p", {}, h("strong", {}, "Saved. "), text + ".")));
        main.querySelector("[data-said]").scrollIntoView({ block: "center" });
      } catch (e) { console.error(e); said.replaceChildren(h("div", { class: "warn" }, h("p", {}, why(e)))); }
    };
    said.setAttribute("data-said", "");
    const save = () => {
      const data = { app: "navo-farm", kind: "field-test", region: trust.region, made: new Date().toISOString(), rows };
      const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), download: `navo-farm-test-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    show("Field test", back("#/trust", "Can I trust it?"), h("h1", {}, `Field test in ${trust.region}`),
      h("div", { class: "warn" }, h("p", {}, "Only answers from a plant disease expert or a laboratory count. Others are saved as practice. Decide what the plant has BEFORE you take the photo. The app shows its answer after, so it cannot change your mind. Record each plant once. Keep the photos it got wrong: they matter most.")),
      form, photoButtons(use), said,
      h("h2", {}, "Results on this phone"),
      rows.length ? [h("div", { class: "table" }, h("table", {}, h("tr", {}, ["Crop", "Photos", "Farms", "Right when named", "Sick but missed"].map((x) => h("th", {}, x))),
        photoCrops().map((k) => { const s = T.score(mine, k, trust.rules); return h("tr", {}, h("td", {}, G.crops[k].name), h("td", {}, `${s.photos} of ${trust.rules.minPhotos}`), h("td", {}, `${s.farms} of ${trust.rules.minFarms}`), h("td", {}, `${s.right} of ${s.told}`), h("td", {}, `${s.missed} of ${s.sick}`)); }))),
        h("p", { class: "small" }, `At most ${trust.rules.maxPerFarm} photos of the same problem count from one farm. Practice photos are not counted. Photos sent for the official result are joined with those of other testers.`),
        btn(`Save the test file (${rows.length} photos)`, save, "main"),
        btn("Undo the last photo", async () => { if (confirm("Remove the last photo? Only do this if you chose the wrong plant or sickness, not because the app was wrong.")) { await S.remove("trials", rows[0].id); trial(); } }, "danger")] : h("p", {}, "No photos yet."));
  }

  // ---------- offline copy ----------
  async function offline() {
    const line = document.getElementById("offline");
    if (!("serviceWorker" in navigator) || !window.isSecureContext) { line.textContent = "Needs internet in this browser"; return; }
    const have = async () => (await Promise.all([V.modelUrl(info), V.RUNTIME].map((u) => caches.match(u)))).every(Boolean);
    const tell = async () => { line.textContent = await have() && navigator.serviceWorker.controller ? "✓ Works without internet" : "Saving to your phone. Keep internet on…"; };
    navigator.serviceWorker.addEventListener("controllerchange", tell);
    try { await navigator.serviceWorker.register("sw.js"); await tell(); await navigator.serviceWorker.ready; if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); await tell(); }
    catch { line.textContent = await have().catch(() => false) ? "✓ Works without internet" : "Not saved yet. Open again with internet"; }
  }

  async function route() {
    const [, page, id] = location.hash.split("/");
    await ({ check: () => id ? checkCrop(id) : check(), result: () => result(now), guide: () => guide(id), topic: () => topicPage(id), records, record: () => recordPage(id), officer, trust: trustPage, trial }[page] || home)();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  async function begin() {
    try {
      [info, trust] = await Promise.all(["model/model.json", "model/validation.json"].map(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); }));
      // A field test counts only for the exact model that was tested.
      for (const c of Object.values(trust.crops)) if (c.status !== "not_tested" && c.model !== info.version) c.status = "not_tested";
    } catch (e) {
      console.error(e);
      return show("Problem", h("h1", {}, "The app did not load fully"), h("p", {}, "Connect to the internet and open it again."));
    }
    window.addEventListener("hashchange", route);
    await route();
    offline();
  }
  window.FarmApp = { search, begun: begin() };
})();
