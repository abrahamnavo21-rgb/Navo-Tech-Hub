// Navo Idea Lab: saving, scoring and all the views. Words and starter ideas live in data.js.
{
const { TOOLS, CHANNELS, G, LIBRARY, PLAN, SPOT, CRIT } = window.LAB;
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const num = (v) => Math.max(0, parseFloat(v) || 0);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const usd = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n * 100) / 100).toLocaleString("en-US");
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => iso(new Date());
const day = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(day(s));
const daysSince = (s) => Math.round((day(today()) - day(s)) / 864e5);
const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const nice = (s) => day(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/* ---------- Saved data ---------- */
const S = { docs: {}, ready: false, local: false, col: null, state: "load" };
let ui = { cur: "", goal: "", pick: [], scoring: "", filter: "all", draft: null, prob: { text: "", who: "" }, chk: {}, paste: "" };
const KEY = "navo-idea-lab";
const str = (v, n = 5000) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, n) : "");
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const okId = (v) => typeof v === "string" && /^[\w-]{1,40}$/.test(v);
const rid = (x) => (okId(x.id) ? x.id : uid());

// Every loaded or pasted record passes through here, so old or odd data cannot break the page.
function clean(d) {
  if (d.kind === "settings") {
    const g = d.goals || {};
    return { kind: "settings", active: okId(d.active) ? d.active : "",
      double: (Array.isArray(d.double) ? d.double : []).filter((k) => CRIT.some((c) => c[0] === k)),
      hours: num(d.hours ?? 8), goals: { money: num(g.money ?? 100), posts: num(g.posts ?? 8), people: num(g.people ?? 10) },
      problems: arr(d.problems).map((p) => ({ id: rid(p), text: str(p.text), who: str(p.who), n: num(p.n) || 1 })),
      checks: arr(d.checks).map((c) => ({ id: rid(c), date: isDay(c.date) ? c.date : today(), money: num(c.money), posts: num(c.posts), people: num(c.people), note: str(c.note) })) };
  }
  const o = { kind: "idea", lib: str(d.lib, 40), created: num(d.created) || Date.now() };
  for (const k of ["name", "problem", "who", "where", "words", "solution", "first", "edge", "offer", "why", "content", "watch", "next"]) o[k] = str(d[k]);
  o.per = str(d.per, 60) || "job";
  o.goals = (Array.isArray(d.goals) ? d.goals : []).filter((g) => Object.hasOwn(G, g));
  o.scores = {}; for (const [k] of CRIT) { const v = Math.round(d.scores?.[k]); if (v >= 1 && v <= 5) o.scores[k] = v; }
  o.tools = arr(d.tools).map((t) => ({ id: rid(t), name: str(t.name), use: str(t.use), dev: str(t.dev), plan: str(t.plan), cost: num(t.cost) }));
  o.budget = arr(d.budget).map((b) => ({ id: rid(b), name: str(b.name), once: num(b.once), month: num(b.month) }));
  o.limit = num(d.limit); o.price = num(d.price); o.cust = num(d.cust ?? 4); o.each = num(d.each ?? 3);
  o.channels = arr(d.channels).filter((c) => Object.hasOwn(CHANNELS, c.id)).map((c) => ({ id: c.id, note: str(c.note) }));
  o.contacts = arr(d.contacts).map((c) => ({ id: rid(c), name: str(c.name), how: str(c.how), stage: Math.min(4, Math.round(num(c.stage))), has: ["yes", "no"].includes(c.has) ? c.has : "", date: isDay(c.date) ? c.date : "", note: str(c.note) }));
  o.msgs = {}; for (const k of ["hello", "follow", "try", "buy"]) if (typeof d.msgs?.[k] === "string") o.msgs[k] = str(d.msgs[k]);
  o.tests = arr(d.tests).map((t) => ({ id: rid(t), what: str(t.what), result: ["yes", "mixed", "no"].includes(t.result) ? t.result : "", learned: str(t.learned) }));
  o.start = isDay(d.start) ? d.start : "";
  o.weeks = arr(d.weeks).map((w) => ({ id: rid(w), tasks: arr(w.tasks).map((t) => ({ id: rid(t), t: str(t.t), d: !!t.d })) }));
  o.done = {}; for (const [k] of STEPS) if (d.done?.[k] === true) o.done[k] = true;
  return o;
}
const STEPS = [["problem", "Problem"], ["customers", "Customers"], ["solution", "Solution"], ["tools", "Tools"], ["budget", "Budget"], ["pricing", "Pricing"], ["marketing", "Marketing"], ["outreach", "Outreach"], ["results", "Results"], ["week", "Weekly plan"]];
const PLANNING = STEPS.slice(0, 7).map((s) => s[0]);

const set = () => S.docs.settings || (S.docs.settings = clean({ kind: "settings" }));
const ideas = () => Object.entries(S.docs).filter(([, d]) => d.kind === "idea").map(([id, d]) => ({ id, d })).sort((a, b) => a.d.created - b.d.created);
const active = () => S.docs[set().active] && set().active;
const curId = () => (S.docs[ui.cur]?.kind === "idea" ? ui.cur : active() || ideas()[0]?.id || "");
const cur = () => S.docs[curId()];

const dirty = new Map(); // id -> "wait" while typing, "busy" while sending
let timer;
function status(s) {
  S.state = s;
  const words = { load: "Opening your saved work…", late: "Cannot reach your saved work yet", saving: "Saving…", fail: "Not saved yet", saved: S.local ? "Saved on this device" : "Saved to your account" };
  $("#saved").innerHTML = words[s] + (s === "fail" ? '<button data-act="retry">Try again</button>' : "");
}
function save(id) {
  dirty.set(id, "wait"); status("saving");
  clearTimeout(timer); timer = setTimeout(flush, 500);
}
let sending = false;
async function flush() {
  clearTimeout(timer);
  if (sending) return;
  sending = true;
  try {
    if (S.local) {
      localStorage.setItem(KEY, JSON.stringify(S.docs)); dirty.clear();
    } else {
      let id;
      while ((id = [...dirty.keys()][0])) {
        dirty.set(id, "busy");
        const d = S.docs[id], go = () => (d ? S.col.doc(id).set(JSON.parse(JSON.stringify(d))) : S.col.doc(id).delete());
        try { await go(); } catch (e) {
          if (e?.code !== "unavailable") throw e;
          await new Promise((r) => setTimeout(r, 800 + Math.random() * 800)); await go();
        }
        if (dirty.get(id) === "busy") dirty.delete(id);
      }
    }
    status("saved");
  } catch { status("fail"); }
  sending = false;
}
addEventListener("visibilitychange", () => { if (document.hidden && dirty.size) flush(); });

function openLocal() {
  S.local = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const [id, d] of Object.entries(raw)) if (okId(id) && d && typeof d === "object") S.docs[id] = clean(d);
  } catch { /* storage is blocked or empty: start fresh */ }
  opened();
}
function opened() { S.ready = true; status("saved"); render(); }
async function open() {
  if (!window.claude?.use) return openLocal();
  const slow = setTimeout(() => { status("late"); $(".wait") && ($(".wait").textContent = "Your saved work cannot be reached yet. Check your internet. This page keeps trying."); }, 10000);
  const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
  const me = db && user && (await user.id());
  if (!me) { clearTimeout(slow); return openLocal(); }
  S.col = db.collection("data/users/" + me);
  S.col.onSnapshot((snap) => {
    if (snap.metadata.fromCache && !S.ready) return;
    clearTimeout(slow);
    const seen = new Set(); let changed = !S.ready;
    for (const doc of snap.docs) {
      seen.add(doc.id);
      if (dirty.has(doc.id)) continue;
      const d = clean(JSON.parse(JSON.stringify(doc.data())));
      if (JSON.stringify(d) !== JSON.stringify(S.docs[doc.id])) { S.docs[doc.id] = d; changed = true; }
    }
    if (!snap.metadata.fromCache) for (const id of Object.keys(S.docs)) if (!seen.has(id) && !dirty.has(id) && id !== "settings") { delete S.docs[id]; changed = true; }
    if (!S.ready) return opened();
    if (changed) later();
  }, () => { clearTimeout(slow); if (S.ready) status("fail"); else $("#main").innerHTML = '<p class="wait">Your saved work could not be opened. Reload the page to try again.</p>'; });
}
// Changes from another device wait until the person stops typing.
let waiting = false, down = false;
const typing = () => document.activeElement?.matches("#main input:not([type=checkbox]),#main textarea,#main select");
function later() { waiting = true; settle(); }
function settle() { if (waiting && !down && !typing()) { waiting = false; render(); } }
addEventListener("focusout", () => setTimeout(settle, 60));
addEventListener("pointerdown", () => { down = true; }, true);
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { down = false; setTimeout(settle, 60); }, true);

/* ---------- Sums ---------- */
const points = (k, v) => (CRIT.find((c) => c[0] === k)[3] ? 6 - v : v); // low cost and low difficulty earn more
function score(s) {
  let got = 0, max = 0;
  for (const [k] of CRIT) { if (!s[k]) return null; const w = set().double.includes(k) ? 2 : 1; got += points(k, s[k]) * w; max += 5 * w; }
  return Math.round((got / max) * 100);
}
const ranked = (list) => list.map((x) => ({ ...x, n: score(x.d.scores) })).sort((a, b) => (b.n ?? -1) - (a.n ?? -1));
const spend = (d) => ({ once: d.budget.reduce((s, b) => s + b.once, 0), month: d.budget.reduce((s, b) => s + b.month, 0) + d.tools.reduce((s, t) => s + t.cost, 0) });
const count = (d) => ({ sent: d.contacts.filter((c) => c.stage >= 1).length, talked: d.contacts.filter((c) => c.stage >= 2).length, yes: d.contacts.filter((c) => c.stage >= 2 && c.has === "yes").length, tried: d.contacts.filter((c) => c.stage >= 3).length, paid: d.contacts.filter((c) => c.stage >= 4).length });
const due = (d) => d.contacts.filter((c) => c.stage >= 1 && c.stage < 4 && c.has !== "no" && c.date && daysSince(c.date) >= 3);
function isDone(d, k) {
  if (PLANNING.includes(k)) return !!d.done[k];
  if (k === "outreach") return count(d).sent >= 10;
  if (k === "results") return count(d).paid >= 1;
  const t = d.weeks.flatMap((w) => w.tasks); return t.length > 0 && t.every((x) => x.d);
}
const doneCount = (d) => STEPS.filter(([k]) => isDone(d, k)).length;
const weekNow = (d) => (d.start ? Math.max(0, Math.min(d.weeks.length - 1, Math.floor(daysSince(d.start) / 7))) : 0);

function fromLib(l) {
  return clean({ kind: "idea", lib: l.id, name: l.name, goals: l.goals, scores: Object.fromEntries(CRIT.map((c, i) => [c[0], l.s[i]])),
    problem: l.problem, who: l.who, where: l.where, solution: l.solution, first: l.first, watch: l.watch, price: l.price, per: l.per, limit: 50,
    tools: l.tools.map((t) => tool(t)), budget: l.budget.map(([name, once, month]) => ({ name, once, month })), channels: l.channels.map((id) => ({ id })), weeks: starter() });
}
const tool = (k) => ({ id: uid(), name: TOOLS[k][0], use: TOOLS[k][1], dev: TOOLS[k][2], plan: TOOLS[k][3], cost: 0 });
const starter = () => PLAN.map((w) => ({ id: uid(), tasks: w.map((t) => ({ id: uid(), t, d: false })) }));
const LIB = LIBRARY.map((l) => ({ id: "lib:" + l.id, l, d: fromLib(l) }));
const saved = (libId) => ideas().find((x) => x.d.lib === libId);

function nextSteps() {
  const all = ideas(), out = [], add = (t, why, go, label) => out.push({ t, why, go, label });
  if (!all.length) { add("Choose a starter idea or add your own", "Save two or three so you have something to compare.", "discover", "Find an idea"); return out; }
  const un = all.find((x) => score(x.d.scores) === null);
  if (un) add(`Finish scoring "${un.d.name}"`, "It needs all five scores before you can rank it.", "compare", "Score it");
  if (!active()) { add("Choose your strongest idea", "Make it your active project so your plan has one clear focus.", "compare", "Compare ideas"); return out; }
  const d = S.docs[active()], c = count(d);
  const late = due(d);
  if (late.length) add(`Follow up with ${late[0].name || "a contact"}` + (late.length > 1 ? ` and ${late.length - 1} more` : ""), "It has been 3 days or more since you last spoke.", "outreach", "Open outreach");
  if (c.paid) add("Ask your paying customer for feedback and one introduction", "Happy customers are the easiest way to find the next one.", "outreach", "Open outreach");
  const open = STEPS.filter(([k]) => PLANNING.includes(k) && !isDone(d, k));
  const why = { problem: "Write it in the words real people use.", customers: "Be clear about who has the problem and where to find them.", solution: "Keep the first version very small.", tools: "Check that the free plans are enough.", budget: "Set the most you are willing to spend.", pricing: "Pick a first price you can test.", marketing: "Choose one or two places to reach people." };
  if (open[0]) add(`Check and finish: ${open[0][1]}`, why[open[0][0]], open[0][0], "Open step");
  if (c.talked >= 10 && c.yes < 5) add("Change the problem or the customer", `Only ${c.yes} of ${c.talked} people said they have this problem.`, "results", "See results");
  if (c.sent < 10) add(`Contact ${plural(10 - c.sent, "more person", "more people")}`, "Talking to real people is the fastest way to test an idea.", "outreach", "Open outreach");
  else if (c.talked < 10) add(`Have ${plural(10 - c.talked, "more conversation")}`, "Ask about the problem first. Do not sell yet.", "outreach", "Open outreach");
  else if (c.yes >= 5 && !c.paid) add(c.tried < 3 ? "Ask people to try the first version" : "Ask someone to pay", "People say the problem is real. Now find out if your solution is worth money.", "outreach", "Open outreach");
  const w = d.weeks[weekNow(d)], t = w?.tasks.find((x) => !x.d);
  if (t) add(t.t || "Unnamed task", `Week ${weekNow(d) + 1} of your plan`, "week", "Open plan");
  if (open[1]) add(`Then finish: ${open[1][1]}`, why[open[1][0]], open[1][0], "Open step");
  if (!set().checks.some((x) => daysSince(x.date) < 7)) add("Do your weekly check-in", "Write down money earned, content posted and people taught.", "progress", "Check in");
  if (!out.length) add("Get your next paying customer", "Repeat what worked, one person at a time.", "outreach", "Open outreach");
  return out;
}

/* ---------- Small building blocks ---------- */
const bar = (pct, over) => `<div class="bar${over ? " over" : ""}" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
const get = (o, path) => path.split(".").reduce((v, k) => (v == null ? v : k[0] === "@" ? v.find((x) => x.id === k.slice(1)) : v[k]), o);
function put(o, path, v) {
  const p = path.split("."), k = p.pop(), t = p.length ? get(o, p.join(".")) : o;
  if (t) t[k] = v; return !!t;
}
// kind: i = current idea, s = settings, u = this screen only
function F(kind, path, label, o = {}) {
  const src = kind === "i" ? cur() : kind === "s" ? set() : ui, v = get(src, path) ?? "";
  const at = `id="${kind}-${esc(path)}" data-${kind}="${esc(path)}"`;
  const el = o.area ? `<textarea ${at} placeholder="${esc(o.ph)}">${esc(v)}</textarea>`
    : o.opts ? `<select ${at}>${o.opts.map(([k, t]) => `<option value="${esc(k)}"${String(v) === String(k) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
    : `<input ${at} ${o.num ? 'type="number" min="0" step="any" inputmode="decimal" data-num' : `type="${o.type || "text"}"`} value="${esc(v)}" placeholder="${esc(o.ph)}"${o.req ? " required" : ""}>`;
  return `<label class="${o.w ? "w" : ""}">${esc(label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ""}${el}</label>`;
}
const btn = (act, label, v = "", cls = "") => `<button type="button" data-act="${act}" data-v="${esc(v)}" class="${cls}">${label}</button>`;
const link = (to, label, cls = "") => `<a class="btn ${cls}" href="#${to}">${label}</a>`;
const head = (t, p) => `<div class="head"><h1>${t}</h1><p>${p}</p></div>`;
const tags = (d) => d.goals.map((g) => `<span class="tag">${G[g]}</span>`).join(" ");
const seg = (act, base, v, label, words) => `<div class="score"><div><b>${label}</b><span class="soft">${v ? words[v - 1] : "Not scored"}</span></div><div class="seg" role="group" aria-label="${label}">${words.map((w, n) => `<button type="button" id="${act}-${esc(base)}-${n}" data-act="${act}" data-v="${esc(base)}" data-n="${n + 1}" aria-pressed="${v === n + 1}" aria-label="${n + 1}: ${w}">${n + 1}</button>`).join("")}</div></div>`;
const out = (k, v) => `<b data-out="${k}">${v}</b>`;

function prompt(text) {
  return `<details><summary>Get help from a free AI chat</summary><p class="soft">Copy this into Claude, ChatGPT or Gemini. Check the answer yourself before you use it.</p><pre>${esc(text)}</pre>${btn("copy", "Copy prompt")}</details>`;
}
const about = (d) => `My business idea: ${d.name}\nProblem: ${d.problem || "(not written yet)"}\nCustomers: ${d.who || "(not written yet)"}\nSolution: ${d.solution || "(not written yet)"}\n\nUse simple words. Do not invent facts or numbers. Tell me what I need to check myself.\n\n`;
function stepFoot(k) {
  const n = STEPS.findIndex((s) => s[0] === k), nx = STEPS[n + 1];
  return `<div class="foot row between">${PLANNING.includes(k) ? `<label class="check"><input type="checkbox" id="done-${k}" data-act="done" data-v="${k}"${cur().done[k] ? " checked" : ""}>I have checked this step and it is true</label>` : "<span></span>"}${nx ? link(nx[0], "Next: " + nx[1], "pri") : link("progress", "See progress", "pri")}</div>`;
}
function picker() {
  const id = curId();
  return `<div class="row between"><label style="flex:1 1 240px;max-width:460px">Idea you are working on<select id="pick-idea" data-act="cur">${ideas().map((x) => `<option value="${esc(x.id)}"${x.id === id ? " selected" : ""}>${esc(x.d.name || "Unnamed idea")}${x.id === active() ? " (active project)" : ""}</option>`).join("")}</select></label>${id === active() ? '<span class="tag on">Active project</span>' : btn("activate", "Make this my active project", id)}</div>`;
}
const strip = () => `<nav class="strip" aria-label="Project steps">${STEPS.map(([k, t]) => `<a href="#${k}"${route() === k ? ' aria-current="page"' : ""}>${t}${isDone(cur(), k) ? '<i class="tick" title="Done"></i>' : ""}</a>`).join("")}</nav>`;

/* ---------- Views ---------- */
function rankList(list, isLib) {
  return `<ol class="rank">${ranked(list).slice(0, isLib ? 5 : 8).map((x) => `<li><div class="row"><strong>${esc(x.d.name || "Unnamed idea")}</strong>${x.id === active() ? '<span class="tag on">Active</span>' : ""}<span class="n">${x.n ?? "–"}</span></div>${bar(x.n)}</li>`).join("")}</ol>` + (isLib ? '<p class="soft">Starter ideas with starter scores. These are guesses, so change them to fit you.</p>' : "");
}
const V = {
  next() {
    const st = nextSteps(), a = active(), d = S.docs[a], mine = ideas(), top = st[0];
    return `<section class="hero"><div class="field"><div class="sec"><h1>${d ? esc(d.name) : mine.length ? "Pick one idea to focus on" : "Find an AI business idea worth your time"}</h1>${d ? `<div><span class="big">${doneCount(d)}<small>of ${STEPS.length} steps done</small></span></div>` : `<p>Find a real problem, compare your options, then test the best one with real people before you spend much money.</p>`}</div>
      <div class="sec"><div><small>Do this next</small><h2>${esc(top.t)}</h2><p>${esc(top.why)}</p></div>${link(top.go, top.label, "pri")}</div></div>
      <div class="sec"><h2>${mine.length ? "Your ideas, best first" : "Starter ideas, best first"}</h2>${rankList(mine.length ? mine : LIB, !mine.length)}<div>${link("compare", "Compare them")}</div></div></section>
      ${st.length > 1 ? `<section class="sec"><h2>After that</h2><ol class="todo">${st.slice(1, 6).map((s) => `<li><div><h3>${esc(s.t)}</h3><span class="soft">${esc(s.why)}</span></div>${link(s.go, s.label)}</li>`).join("")}</ol></section>` : ""}
      <section class="sec"><h2>How this works</h2><ol class="todo">${[["Find", "Look for a problem people have often. Save a starter idea or add your own.", "discover", "Discover"], ["Compare", "Score each idea and make the strongest one your active project.", "compare", "Compare"], ["Test", "Talk to 10 people, let 3 try it and get 1 to pay.", "outreach", "Outreach"], ["Grow", "Work through a small weekly plan and record what happens.", "progress", "Progress"]].map((s) => `<li><div><h3>${s[0]}</h3><span class="soft">${s[1]}</span></div>${link(s[2], s[3])}</li>`).join("")}</ol></section>`;
  },
  discover() {
    const list = LIB.filter((x) => !ui.goal || x.l.goals.includes(ui.goal)), P = set().problems;
    return head("Discover problems worth solving", "Good business ideas start with a problem that happens often. Write down what you hear, or begin with a starter idea.") +
      `<section class="sec"><h2>Problem notebook</h2><div class="two"><form class="sec" data-form="prob">${F("u", "prob.text", "What problem did you see or hear?", { area: 1, req: 1, ph: "Example: The pharmacy owner spends every Sunday counting stock by hand" })}${F("u", "prob.who", "Who has it?", { ph: "Example: small pharmacy owners" })}<div>${`<button class="pri">Save problem</button>`}</div></form>
      <div class="sec"><h3>Questions that help you spot one</h3><ul style="margin:0;padding-left:20px">${SPOT.map((q) => `<li>${q}</li>`).join("")}</ul></div></div>
      ${P.length ? [...P].sort((a, b) => b.n - a.n).map((p) => `<div class="item"><div class="row between"><div style="flex:1 1 280px"><h3>${esc(p.text)}</h3><span class="soft">${esc(p.who || "Customer not written yet")}. Heard ${plural(p.n, "time")}.</span></div><div class="row">${btn("heard", "Heard it again", p.id)}${btn("toidea", "Turn into an idea", p.id, "pri")}${btn("delprob", "Delete", p.id, "text")}</div></div></div>`).join("") : '<p class="soft">No problems saved yet. When you hear the same one three times, it is worth testing.</p>'}</section>
      <section class="sec"><div class="row between"><h2>Starter ideas</h2><div class="chips" role="group" aria-label="Show ideas for">${[["", "All goals"], ...Object.entries(G)].map(([k, t]) => `<button type="button" id="goal-${k || "all"}" data-act="goal" data-v="${k}" aria-pressed="${ui.goal === k}">${t}</button>`).join("")}</div></div>
      <p class="soft">Prices, costs and scores are starting guesses in US dollars. Check them with people near you.</p>
      <div class="lib">${ranked(list).map(({ l, d, n }) => { const m = spend(d), s = saved(l.id); return `<article class="idea"><div><h3>${l.name}</h3><span class="n" title="Starter score out of 100">${n}</span></div><div><p>${l.problem}</p><p><b>What you sell:</b> ${l.solution}</p><p class="soft">Start with about ${usd(m.once + m.month)}. First price about ${usd(l.price)} per ${l.per}.</p><div class="row">${tags(d)}</div></div><div>${s ? btn("openidea", "Saved. Open it", s.id) : btn("savelib", "Save this idea", l.id, "pri")}</div></article>`; }).join("")}</div></section>
      ${prompt("Help me find real problems I could solve with free or low-cost AI tools. My goals are to become an AI entrepreneur, AI content creator and AI educator. Ask me 5 short questions, one at a time, about the people, work and businesses around me. Then list 5 problems that happen every week, who has each one, and one question I should ask real people to check it. Do not invent statistics.")}`;
  },
  compare() {
    const mine = ideas(), isLib = !mine.length, list = ranked(isLib ? LIB : mine), best = list[0];
    let pick = ui.pick.map((id) => list.find((x) => x.id === id)).filter(Boolean); if (!pick.length) pick = list.slice(0, 3);
    const sc = mine.find((x) => x.id === ui.scoring) || mine.find((x) => x.id === curId());
    return head("Compare and score your ideas", "A score helps you choose what to test first. It does not prove an idea will work. Only real customers can do that.") +
      `<section class="hero"><div class="field"><div class="sec"><h2>${best.n === null ? "Score an idea to rank it" : "Strongest: " + esc(best.d.name)}</h2>${best.n === null ? "" : `<span class="big">${best.n}<small>out of 100</small></span>`}</div>${best.n === null ? "" : isLib ? btn("savelib", "Save this idea", best.l.id, "pri") : best.id === active() ? "<p>This is your active project.</p>" : btn("activate", "Make this my active project", best.id, "pri")}</div>
      <div class="sec"><h2>All ideas, best first</h2>${isLib ? '<p class="soft">You have not saved any ideas yet, so these are the starter ideas.</p>' : ""}<ol class="rank">${list.map((x) => `<li><label class="check" style="min-height:32px"><input type="checkbox" id="cmp-${esc(x.id)}" data-act="pick" data-v="${esc(x.id)}"${pick.includes(x) ? " checked" : ""}><strong>${esc(x.d.name || "Unnamed idea")}</strong>${x.id === active() ? '<span class="tag on">Active</span>' : ""}<span class="n">${x.n ?? "–"}</span></label>${bar(x.n)}</li>`).join("")}</ol><p class="soft">Tick up to 3 to see them side by side.</p></div></section>
      <section class="sec"><h2>Side by side</h2><p class="soft">A longer bar is always better. For cost and difficulty, low gives a long bar.</p>${CRIT.map(([k, t, w]) => `<div class="crit"><h3>${t}</h3>${pick.map((x) => { const v = x.d.scores[k]; return `<div class="line"><span>${esc(x.d.name || "Unnamed idea")}</span>${bar(v ? points(k, v) * 20 : 0)}<span class="soft">${v ? w[v - 1] : "Not scored"}</span></div>`; }).join("")}</div>`).join("")}
      ${(() => { const row = (t, f, w) => { const m = Math.max(1, ...pick.map((x) => f(x.d))); return `<div class="crit"><h3>${t}</h3>${pick.map((x) => `<div class="line"><span>${esc(x.d.name || "Unnamed idea")}</span>${bar((f(x.d) / m) * 100)}<span class="soft">${w(x.d)}</span></div>`).join("")}</div>`; }; return '<p class="soft" style="margin-top:10px">In the next two, bar length shows the dollar amount.</p>' + row("Money needed for the first month", (d) => spend(d).once + spend(d).month, (d) => usd(spend(d).once + spend(d).month)) + row("First price", (d) => d.price, (d) => (d.price ? `${usd(d.price)} per ${esc(d.per)}` : "Not set")); })()}</section>
      ${sc ? `<section class="sec"><h2>Score an idea</h2><div class="two"><label>Idea<select id="pick-score" data-act="scoring">${mine.map((x) => `<option value="${esc(x.id)}"${x === sc ? " selected" : ""}>${esc(x.d.name || "Unnamed idea")}</option>`).join("")}</select></label><div class="row" style="align-self:end">${btn("openidea", "Open this idea", sc.id)}${sc.id === active() ? "" : btn("activate", "Make active", sc.id)}${btn("delidea", "Delete", sc.id, "text")}</div>${CRIT.map(([k, t, w]) => seg("score", sc.id + "." + k, sc.d.scores[k], t, w)).join("")}</div></section>` : ""}
      <section class="sec"><h2>What matters most to you?</h2><p class="soft">Anything you turn on counts double in every score.</p><div class="chips">${CRIT.map(([k, t]) => `<button type="button" id="dbl-${k}" data-act="double" data-v="${k}" aria-pressed="${set().double.includes(k)}">${t}</button>`).join("")}</div></section>`;
  },
  problem: () => head("The problem", "Describe one problem clearly. If you cannot explain it in one sentence, talk to more people first.") +
    `<section class="two">${F("i", "name", "Idea name", { w: 1 })}<div class="lab">Goals this idea supports<div class="chips">${Object.entries(G).map(([k, t]) => `<button type="button" id="ig-${k}" data-act="igoal" data-v="${k}" aria-pressed="${cur().goals.includes(k)}">${t}</button>`).join("")}</div></div>${F("i", "problem", "What is the problem?", { area: 1, hint: "Who struggles, with what, and what does it cost them?" })}${F("i", "words", "What did real people say about it?", { area: 1, hint: "Write their exact words. This is your best proof.", ph: "Example: I lost two orders last week because I saw the message late" })}</section>
    ${cur().watch ? `<section class="panel"><h3>Be careful about this</h3><p>${esc(cur().watch)}</p></section>` : ""}
    <section class="sec"><h2>Score it</h2><div class="two">${CRIT.map(([k, t, w]) => seg("score", curId() + "." + k, cur().scores[k], t, w)).join("")}<div class="lab">Score out of 100<span class="big" style="font-size:64px">${score(cur().scores) ?? "–"}</span></div></div></section>` +
    prompt(about(cur()) + "Give me 8 questions to ask people about this problem. The questions must be about what they did in the past, not about my idea. Explain in one line what a strong answer sounds like for each."),
  customers: () => head("Target customers", "Choose a small group you can reach this week. You can serve more people later.") +
    `<section class="two">${F("i", "who", "Who has this problem most?", { area: 1, hint: "Think of their work, their size and their place." })}${F("i", "where", "Where can you find them?", { area: 1, hint: "Real places, groups and pages." })}</section>
    <section class="panel"><h3>Quick test: can you name 10 of them?</h3><p>You have ${plural(cur().contacts.length, "person", "people")} on your outreach list. ${cur().contacts.length >= 10 ? "That is enough to start testing." : "If you cannot reach 10, choose a group closer to you."}</p><div>${link("outreach", "Add people")}</div></section>` +
    prompt(about(cur()) + "Describe 3 different customer groups who may have this problem. For each: what a normal day looks like, how they solve it now, who decides to pay, and where I can meet 10 of them this week without spending money."),
  solution: () => head("Solution", "Say what the customer gets. Then shrink it to a version you can make in a few days.") +
    `<section class="two">${F("i", "solution", "What will you do for them?", { area: 1 })}${F("i", "first", "What is the smallest first version?", { area: 1, hint: "Doing it by hand for one person is fine." })}${F("i", "edge", "Why would they choose you?", { area: 1, hint: "You are nearby, you explain simply, you check the AI's work." })}</section>` +
    prompt(about(cur()) + "Suggest 3 ways to solve this problem using free AI tools. For each: what I do by hand, what the AI does, how long the first version takes a beginner to make, and what could go wrong. Tell me which one to test first."),
  tools: () => { const d = cur(), left = Object.entries(TOOLS).filter(([, t]) => !d.tools.some((x) => x.name === t[0]));
    return head("Tools you need", "Start with free plans. Pay only when a paying customer needs it.") +
    `<section class="sec"><div class="facts"><div>${out("tn", d.tools.length)}<span>tools on your list</span></div><div>${out("tc", usd(d.tools.reduce((s, t) => s + t.cost, 0)))}<span>tool cost each month</span></div></div>
    ${d.tools.map((t) => `<div class="item"><div class="cols c-tool">${F("i", `tools.@${t.id}.name`, "Tool")}${F("i", `tools.@${t.id}.use`, "What you use it for", { w: 1 })}${F("i", `tools.@${t.id}.cost`, "$ each month", { num: 1 })}${btn("deltool", "Remove", t.id, "text")}</div>${t.dev ? `<span class="soft">${esc(t.dev)}. ${esc(t.plan)}.</span>` : ""}</div>`).join("") || "<p>No tools yet. Add one below.</p>"}
    <div class="sec"><h3>Add a tool</h3><div class="chips">${left.map(([k, t]) => btn("addtool", t[0], k)).join("")}${btn("addtool", "Something else")}</div><p class="soft">Free plans have limits and can change. Check the tool's own website before you depend on it.</p></div></section>`; },
  budget: () => { const d = cur(), m = spend(d), t = m.once + m.month;
    return head("Startup budget", "Know the most you can afford to lose while you test, then stay under it.") +
    `<section class="two"><div class="sec">${F("i", "limit", "The most I will spend in the first month ($)", { num: 1 })}</div><div class="sec" data-out="bud">${budBar(d)}</div></section>
    <section class="sec"><div class="facts"><div>${out("bo", usd(m.once))}<span>to buy once</span></div><div>${out("bm", usd(m.month))}<span>every month, tools included</span></div><div>${out("bt", usd(t))}<span>for the first month</span></div><div>${out("b3", usd(m.once + m.month * 3))}<span>for three months</span></div></div>
    ${d.budget.map((b) => `<div class="item"><div class="cols c-bud">${F("i", `budget.@${b.id}.name`, "What you pay for", { w: 1 })}${F("i", `budget.@${b.id}.once`, "Buy once ($)", { num: 1 })}${F("i", `budget.@${b.id}.month`, "Each month ($)", { num: 1 })}${btn("delbud", "Remove", b.id, "text")}</div></div>`).join("")}<div>${btn("addbud", "Add a cost")}</div></section>`; },
  pricing: () => { const d = cur();
    return head("Pricing", "Pick a first price, test it with real people, then change it. Your time is a cost too.") +
    `<section class="two">${F("i", "price", "Your price ($)", { num: 1 })}${F("i", "per", "For each", { ph: "job, month, person, class" })}${F("i", "offer", "What does the customer get for this price?", { area: 1, hint: "Include how many changes are free and when you will finish." })}${F("i", "why", "Why is this price fair?", { area: 1, hint: "What do they pay now? What does the problem cost them?" })}</section>
    <section class="sec"><h2>What could you earn?</h2><div class="two">${F("i", "cust", "Paying customers each month", { num: 1 })}${F("i", "each", "Hours you spend on each customer", { num: 1 })}${F("s", "goals.money", "My monthly income goal ($)", { num: 1 })}${F("s", "hours", "Hours I can work each week", { num: 1 })}</div><div data-out="earn">${earn(d)}</div><p class="soft">These are sums from your numbers, not a promise. They leave out tax and payment charges.</p></section>` +
    prompt(about(d) + `My price is ${usd(d.price)} per ${d.per}. Give me 3 simple packages (small, main, large) with what is included in each, and 4 polite questions I can ask to learn what customers pay today.`); },
  marketing: () => { const d = cur();
    return head("Marketing channels", "Use one or two channels well. Add more only when those bring you conversations.") +
    `<section class="sec"><h2>Where will you reach people?</h2>${Object.entries(CHANNELS).map(([k, c]) => { const on = d.channels.find((x) => x.id === k); return `<div class="item"><label class="check"><input type="checkbox" id="ch-${k}" data-act="chan" data-v="${k}"${on ? " checked" : ""}><span><b>${c[0]}</b><br><span class="soft">${c[1]}</span></span></label>${on ? F("i", `channels.@${k}.note`, "My plan for this channel", { ph: "Which groups, which day, how many people?" }) : ""}</div>`; }).join("")}</section>
    <section class="sec"><h2>Content you can make</h2><p>Each video or post can bring customers and teach people at the same time.</p><ul style="margin:0;padding-left:20px;display:grid;gap:6px"><li>Show the problem in 10 seconds, then fix one part of it.</li><li>Show a before and after, with permission.</li><li>Explain one mistake beginners make.</li><li>Record yourself solving the problem step by step.</li><li>Answer one question a real customer asked you.</li></ul>${F("i", "content", "My content ideas", { area: 1, ph: "One idea on each line" })}</section>` +
    prompt(about(d) + "Write 5 short video ideas for people with this problem. For each: a first line that gets attention, 3 simple steps to show on screen, and one question to ask at the end. No exaggerated claims."); },
  outreach: () => { const d = cur(), c = count(d), late = due(d), list = d.contacts.filter((x) => ui.filter === "all" || (ui.filter === "due" ? late.includes(x) : x.stage === +ui.filter));
    return head("Customer outreach", "Ask about the problem first. Your goal is to learn, and a sale comes later.") +
    `<section class="sec"><div class="facts">${[["sent", "contacted"], ["talked", "talked to"], ["tried", "tried it"], ["paid", "paid"]].map(([k, t]) => `<div>${out("c-" + k, c[k])}<span>${t}</span></div>`).join("")}</div>
    <div class="row between"><h2>People</h2>${btn("addcon", "Add a person", "", "pri")}</div>
    ${d.contacts.length ? `<div class="chips" role="group" aria-label="Filter people">${[["all", "Everyone"], ["due", `Follow up (${late.length})`], ...STAGE.map((s, n) => [n, s])].map(([k, t]) => `<button type="button" id="fl-${k}" data-act="filter" data-v="${k}" aria-pressed="${ui.filter === String(k)}">${t}</button>`).join("")}</div>` : "<p>Nobody here yet. Add 10 people who may have this problem. Start with people you can reach today.</p>"}
    ${list.map((x) => { const p = `contacts.@${x.id}.`; return `<div class="item"><div class="cols c-con">${F("i", p + "name", "Name")}${F("i", p + "how", "How to reach them", { ph: "Phone, page or place" })}${F("i", p + "stage", "Stage", { opts: STAGE.map((s, n) => [n, s]) })}${F("i", p + "has", "Has the problem?", { opts: [["", "Not asked yet"], ["yes", "Yes"], ["no", "No"]] })}${F("i", p + "date", "Last contact", { type: "date" })}<div class="w" style="grid-column:span 2">${F("i", p + "note", "What they said")}</div>${btn("delcon", "Delete", x.id, "text")}</div>${late.includes(x) ? `<span><span class="tag on">Follow up</span> Last contact was ${nice(x.date)}.</span>` : ""}</div>`; }).join("") || (d.contacts.length ? "<p>Nobody matches this filter.</p>" : "")}</section>
    <section class="sec"><h2>Messages you can send</h2><p class="soft">Change the words so they sound like you. Then copy the message into WhatsApp, SMS or email.</p><div class="two">${Object.entries(MSG).map(([k, [t, f]]) => `<div class="sec"><label>${t}<textarea id="msg-${k}" data-msg="${k}" style="min-height:190px">${esc(d.msgs[k] ?? f(d))}</textarea></label><div class="row">${btn("copymsg", "Copy message", k)}${d.msgs[k] != null ? btn("resetmsg", "Use the original", k, "text") : ""}</div></div>`).join("")}</div></section>`; },
  results: () => { const d = cur(), c = count(d), v = verdict(d);
    return head("Validation results", "These numbers come from your outreach list, so keep the stages up to date.") +
    `<section class="hero"><div class="field"><h2>${v[0]}</h2><p>${v[1]}</p>${link(v[2], v[3], "pri")}</div><div class="sec">${[["talked", 10, "People you talked to"], ["yes", 5, "Said they have the problem"], ["tried", 3, "Tried your solution"], ["paid", 1, "Paid you"]].map(([k, n, t]) => `<div class="sec" style="gap:6px"><div class="row between"><b>${t}</b><span>${c[k]} of ${n}</span></div>${bar((c[k] / n) * 100)}</div>`).join("")}<p class="soft">These targets are simple rules of thumb for a first test.</p></div></section>
    <section class="sec"><div class="row between"><h2>Small tests</h2>${btn("addtest", "Add a test", "", "pri")}</div>${d.tests.map((t) => `<div class="item"><div class="two">${F("i", `tests.@${t.id}.what`, "What did you test?", { area: 1, ph: "Example: Will 3 shop owners pay $40 for setup?" })}${F("i", `tests.@${t.id}.learned`, "What did you learn?", { area: 1 })}${F("i", `tests.@${t.id}.result`, "Did it work?", { opts: [["", "Not finished"], ["yes", "Yes"], ["mixed", "Partly"], ["no", "No"]] })}<div style="align-self:end">${btn("deltest", "Delete", t.id, "text")}</div></div></div>`).join("") || '<p class="soft">No tests yet. Try things like a new price, a different message or a free demo.</p>'}</section>
    <section class="sec">${F("i", "next", "My decision after this test", { area: 1, hint: "Keep going, change something, or stop. Write why." })}</section>`; },
  week: () => { const d = cur(), now = weekNow(d), all = d.weeks.flatMap((w) => w.tasks), n = all.filter((t) => t.d).length;
    return head("Weekly action plan", "A few small tasks each week. Change, add or remove anything.") +
    `<section class="two"><div class="sec">${F("i", "start", "Week 1 starts on", { type: "date", hint: "Set when you make the idea your active project." })}</div><div class="sec" style="gap:8px"><div class="row between"><b>Tasks finished</b><span>${n} of ${all.length}</span></div>${bar(all.length ? (n / all.length) * 100 : 0)}</div></section>
    ${d.weeks.map((w, i) => `<section class="week"><div class="row between"><h2>Week ${i + 1}</h2><span class="row">${d.start ? `<span class="soft">${nice(addDays(d.start, i * 7))} to ${nice(addDays(d.start, i * 7 + 6))}</span>` : ""}${d.start && i === now && daysSince(d.start) >= 0 && daysSince(d.start) < d.weeks.length * 7 ? '<span class="tag on">This week</span>' : ""}</span></div>
    ${w.tasks.map((t) => `<div class="t${t.d ? " d" : ""}"><input type="checkbox" id="t-${t.id}" data-act="task" data-v="${w.id}.${t.id}" aria-label="Done: ${esc(t.t)}"${t.d ? " checked" : ""}><textarea rows="1" id="tt-${t.id}" data-i="weeks.@${w.id}.tasks.@${t.id}.t" aria-label="Task" placeholder="What will you do?">${esc(t.t)}</textarea>${btn("deltask", "Remove", w.id + "." + t.id, "text")}</div>`).join("")}
    <div class="row">${btn("addtask", "Add a task", w.id)}${btn("delweek", "Remove week", w.id, "text")}</div></section>`).join("")}
    <div class="row">${btn("addweek", "Add a week", "", "pri")}${d.weeks.length ? "" : btn("starter", "Use the 4-week starter plan")}</div>`; },
  progress() {
    const s = set(), mon = today().slice(0, 7), M = s.checks.filter((c) => c.date.startsWith(mon)), sum = (k) => M.reduce((a, c) => a + c[k], 0), d = S.docs[active()];
    return head("Progress", "Track your three goals together: earning, creating and teaching.") +
    `<section class="hero"><div class="field"><div><span class="big">${usd(sum("money"))}</span><p>earned this month</p></div><div class="sec">${F("s", "goals.money", "Monthly income goal ($)", { num: 1 })}</div></div><div class="sec">${[["money", "AI entrepreneur: money earned", usd], ["posts", "AI content creator: posts and videos", String], ["people", "AI educator: people taught", String]].map(([k, t, f]) => `<div class="sec" style="gap:6px"><div class="row between"><b>${t}</b><span>${f(sum(k))} of ${f(s.goals[k])}</span></div>${bar(s.goals[k] ? (sum(k) / s.goals[k]) * 100 : 0)}</div>`).join("")}<div class="two">${F("s", "goals.posts", "Posts goal each month", { num: 1 })}${F("s", "goals.people", "People to teach each month", { num: 1 })}</div></div></section>
    <section class="sec"><h2>Weekly check-in</h2><form data-form="check" class="sec"><div class="cols c-chk" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${F("u", "chk.money", "Money earned ($)", { num: 1 })}${F("u", "chk.posts", "Posts and videos", { num: 1 })}${F("u", "chk.people", "People taught", { num: 1 })}</div>${F("u", "chk.note", "What did you learn this week?", { ph: "One sentence is enough" })}<div><button class="pri">Save check-in</button></div></form>
    ${[...s.checks].sort((a, b) => b.date.localeCompare(a.date)).map((c) => { const p = `checks.@${c.id}.`; return `<div class="item"><div class="cols c-chk">${F("s", p + "date", "Date", { type: "date", w: 1 })}${F("s", p + "money", "Money ($)", { num: 1 })}${F("s", p + "posts", "Posts", { num: 1 })}${F("s", p + "people", "People", { num: 1 })}${btn("delcheck", "Delete", c.id, "text")}</div>${F("s", p + "note", "What I learned")}</div>`; }).join("")}</section>
    <section class="sec"><h2>${d ? "Steps for " + esc(d.name) : "Project steps"}</h2>${d ? `<ol class="todo">${STEPS.map(([k, t]) => `<li><div><h3>${t}</h3><span class="soft">${isDone(d, k) ? "Done" : k === "outreach" ? `${count(d).sent} of 10 people contacted` : k === "results" ? "Done when 1 person pays" : k === "week" ? `${d.weeks.flatMap((w) => w.tasks).filter((x) => x.d).length} of ${d.weeks.flatMap((w) => w.tasks).length} tasks finished` : "Not checked yet"}</span></div>${btn("gostep", isDone(d, k) ? "Look again" : "Open", k)}</li>`).join("")}</ol>` : `<p>Choose an active project to see its steps here.</p><div>${link("compare", "Choose one", "pri")}</div>`}</section>
    <section class="sec"><details${ui.paste ? " open" : ""}><summary>Back up or move your data</summary><div class="sec"><p>${S.local ? "Your work is saved in this browser only. Clearing the browser deletes it, so copy a backup sometimes." : "Your work is saved privately to your account and opens on your phone and laptop."}</p><div>${btn("backup", "Copy a backup")}</div>${F("u", "paste", "Paste a backup here to add it", { area: 1, hint: "An idea with the same ID is replaced by the backup." })}<div>${btn("restore", "Add this backup")}</div></div></details></section>`;
  }
};
const STAGE = ["To contact", "Contacted", "Talked", "Tried it", "Paid"];
const small = (t) => (t || "").trim().replace(/[.\s]+$/, "");
const MSG = {
  hello: ["First message", (d) => `Hello [name], this is [your name]. I am learning how ${small(d.who).split(/[.,]/)[0].toLowerCase() || "people"} deal with this problem:\n\n"${small(d.problem) || "[write the problem]"}."\n\nDoes this happen to you? If yes, could I ask you 3 short questions this week? I am not selling anything today.`],
  follow: ["Follow-up", () => `Hello [name], I know you are busy, so this is just a short reminder. Would 10 minutes on [day] work for you? If this is not a problem for you, that is also helpful to know. Thank you.`],
  try: ["Ask them to try it", (d) => `Hello [name], thank you for telling me about your experience. I made a small first version that may help.\n\n${small(d.first) || "[describe the first version]"}.\n\nWould you like to try it for free this week? I only ask for your honest feedback.`],
  buy: ["Ask for the sale", (d) => `Hello [name], I am glad you tried it. If it was useful, I can do the full service for you:\n\n${small(d.solution) || "[describe the service]"}.\n\nThe price is ${usd(d.price)} per ${d.per || "job"}. Would you like me to start on [day]?`]
};
function budBar(d) {
  const m = spend(d), t = m.once + m.month;
  return `<div class="row between"><b>First month</b><span>${usd(t)} of ${d.limit ? usd(d.limit) : "no limit set"}</span></div>${bar(d.limit ? (t / d.limit) * 100 : 0, d.limit && t > d.limit)}<p>${!d.limit ? "Set a limit to see if your plan fits." : t > d.limit ? `This is ${usd(t - d.limit)} over your limit. Remove something or find a free choice.` : `You stay ${usd(d.limit - t)} under your limit.`}</p>`;
}
function earn(d) {
  const m = spend(d).month, inc = d.price * d.cust, h = d.cust * d.each, can = set().hours * 4, keep = inc - m, need = d.price ? Math.ceil((set().goals.money + m) / d.price) : 0;
  return `<div class="facts"><div><b>${usd(keep)}</b><span>left each month after ${usd(m)} in costs</span></div><div><b>${h ? usd(keep / h) : "–"}</b><span>for each hour you work</span></div><div><b>${d.price ? need : "–"}</b><span>customers a month to reach your goal</span></div><div><b>${Math.round(h * 10) / 10}</b><span>hours of work a month, and you have about ${can}</span></div></div>${h > can ? "<p><b>This is more time than you have.</b> Raise the price, save time on each job, or take fewer customers.</p>" : ""}`;
}
function verdict(d) {
  const c = count(d);
  if (c.paid && c.yes >= 5) return ["Strong sign. Keep going", `${plural(c.paid, "person", "people")} paid and ${c.yes} said the problem is real. Find more people like them.`, "outreach", "Find the next customer"];
  if (c.paid) return ["You made a sale. Now check it can repeat", `${plural(c.yes, "person", "people")} said the problem is real so far. Try to reach 5.`, "outreach", "Talk to more people"];
  if (c.talked < 10) return ["Too early to know", `Talk to ${plural(10 - c.talked, "more person", "more people")} before you decide.`, "outreach", "Open outreach"];
  if (c.yes < 5) return ["Weak sign. Change something", "Fewer than 5 people said they have this problem. Try a different customer or a different problem.", "customers", "Change the customer"];
  if (c.tried < 3) return ["The problem looks real", `Now let ${plural(3 - c.tried, "more person", "more people")} try your first version.`, "outreach", "Invite someone"];
  return ["People try it but have not paid", "Ask what would make it worth paying for. Then check the price and what is included.", "pricing", "Check the price"];
}

/* ---------- Drawing the page ---------- */
const route = () => { const h = location.hash.slice(1); return Object.hasOwn(V, h) ? h : "next"; };
const NAV = [["Start", [["next", "Next steps"], ["discover", "Discover"], ["compare", "Compare"]]], ["Plan", STEPS.slice(0, 7)], ["Test and grow", [...STEPS.slice(7), ["progress", "Progress"]]]];
function render() {
  if (!S.ready) return;
  const r = route(), step = STEPS.some((s) => s[0] === r), d = cur(), here = (k) => (k === r ? ' aria-current="page"' : "");
  $("#side").innerHTML = NAV.map(([t, l]) => `<b>${t}</b>` + l.map(([k, n]) => `<a href="#${k}"${here(k)}>${n}${d && STEPS.some((s) => s[0] === k) && isDone(d, k) ? '<i class="tick" title="Done"></i>' : ""}</a>`).join("")).join("");
  const last = STEPS.some((s) => s[0] === ui.step) ? ui.step : "problem"; if (step) ui.step = r;
  $("#tabs").innerHTML = [["next", "Next"], ["discover", "Discover"], ["compare", "Compare"], [step ? r : last, "Project"], ["progress", "Progress"]].map(([k, n]) => `<a href="#${k}"${here(k)}>${n}</a>`).join("");
  const f = document.activeElement?.id, open = [...document.querySelectorAll("#main details")].map((x) => x.open);
  $("#main").innerHTML = step ? (d ? picker() + strip() + V[r]() + stepFoot(r) : head(STEPS.find((s) => s[0] === r)[1], "Save an idea first, then plan it here.") + `<div class="row">${link("discover", "See starter ideas", "pri")}${btn("new", "Add my own idea")}</div>`) : V[r]();
  if (drawn === r) document.querySelectorAll("#main details").forEach((x, i) => { if (open[i]) x.open = true; });
  drawn = r; fit();
  if (f) document.getElementById(f)?.focus({ preventScroll: true });
  $(".strip [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
}
let drawn = "";
// Task boxes grow so the whole task can be read on a phone.
function fit() { document.querySelectorAll(".week textarea").forEach((e) => { e.style.height = "0"; e.style.height = e.scrollHeight + 4 + "px"; }); }
addEventListener("resize", fit);
addEventListener("hashchange", () => { render(); scrollTo(0, 0); $("#main").focus({ preventScroll: true }); });
// While typing, only the numbers change, so the field keeps its place.
function live() {
  const d = cur(), m = spend(d), c = count(d), o = { tn: d.tools.length, tc: usd(d.tools.reduce((s, t) => s + t.cost, 0)), bo: usd(m.once), bm: usd(m.month), bt: usd(m.once + m.month), b3: usd(m.once + m.month * 3), bud: budBar(d), earn: earn(d), "c-sent": c.sent, "c-talked": c.talked, "c-tried": c.tried, "c-paid": c.paid };
  document.querySelectorAll("#main [data-out]").forEach((e) => { e.innerHTML = o[e.dataset.out]; });
}

let undo, toastT;
function toast(text, back) {
  undo = back; $("#toast").innerHTML = `<span>${esc(text)}</span>${back ? '<button type="button" data-act="undo">Undo</button>' : ""}`; $("#toast").hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { $("#toast").hidden = true; }, back ? 9000 : 3500);
}
function dialog() {
  const D = ui.draft, dl = $("#dlg");
  if (!D) { if (dl.open) dl.close(); return; }
  const f = document.activeElement?.id;
  dl.innerHTML = `<form data-form="idea"><h2 id="dlg-h">Add an idea</h2>${F("u", "draft.name", "Short name", { req: 1, ph: "Example: Menu design for food sellers" })}${F("u", "draft.problem", "What problem does it solve?", { area: 1 })}${F("u", "draft.who", "Who has this problem?")}<div class="lab">Which goals does it support?<div class="chips">${Object.entries(G).map(([k, t]) => `<button type="button" id="dg-${k}" data-act="dgoal" data-v="${k}" aria-pressed="${D.goals.includes(k)}">${t}</button>`).join("")}</div></div><h3>Quick score</h3><p class="soft">Your best guess is fine. You can change it later.</p>${CRIT.map(([k, t, w]) => seg("dscore", k, D.scores[k], t, w)).join("")}<div class="row"><button class="pri">Save idea</button>${btn("close", "Cancel")}</div></form>`;
  if (!dl.open) dl.showModal();
  if (f) document.getElementById(f)?.focus({ preventScroll: true });
}
$("#dlg").addEventListener("close", () => { ui.draft = null; });
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Copying is blocked here. Select the text and copy it yourself."); }
}
function addIdea(d) { const id = uid(); S.docs[id] = d; save(id); ui.cur = id; return id; }
function drop(list, id, what, owner) {
  const n = list.findIndex((x) => x.id === id); if (n < 0) return;
  const [x] = list.splice(n, 1); save(owner);
  toast(what + " removed", () => { list.splice(n, 0, x); save(owner); });
}

// Buttons. v = the value on the button, d = the idea on screen, c = its id.
const A = {
  new() { ui.draft = { name: "", problem: "", who: "", goals: [], scores: {}, from: "" }; dialog(); },
  close() { ui.draft = null; dialog(); },
  dgoal(v) { const g = ui.draft.goals; g.includes(v) ? g.splice(g.indexOf(v), 1) : g.push(v); dialog(); },
  dscore(v, e) { ui.draft.scores[v] = +e.dataset.n; dialog(); },
  goal(v) { ui.goal = v; }, filter(v) { ui.filter = v; },
  savelib(v) { if (saved(v)) return; const l = LIBRARY.find((x) => x.id === v), first = !ideas().length, id = addIdea(fromLib(l)); if (first) ui.scoring = id; toast("Saved to your ideas"); },
  openidea(v) { ui.cur = v; location.hash = "problem"; },
  gostep(v) { ui.cur = active(); location.hash = v; },
  activate(v) {
    const d = S.docs[v], old = set().active; if (!d) return;
    set().active = v; ui.cur = v; save("settings");
    if (!d.start) d.start = today(); if (!d.weeks.length) d.weeks = starter(); save(v);
    toast(`"${d.name}" is now your active project`, () => { set().active = old; save("settings"); });
  },
  delidea(v) {
    const d = S.docs[v], was = set().active === v; delete S.docs[v]; save(v); if (was) { set().active = ""; save("settings"); }
    toast("Idea deleted", () => { S.docs[v] = d; save(v); if (was) { set().active = v; save("settings"); } });
  },
  score(v, e) { const [id, k] = v.split("."); if (S.docs[id]) { S.docs[id].scores[k] = +e.dataset.n; ui.scoring = id; save(id); } },
  double(v) { const x = set().double; x.includes(v) ? x.splice(x.indexOf(v), 1) : x.push(v); save("settings"); },
  heard(v) { set().problems.find((p) => p.id === v).n++; save("settings"); },
  toidea(v) { const p = set().problems.find((x) => x.id === v); A.new(); Object.assign(ui.draft, { problem: p.text, who: p.who, scores: p.n >= 3 ? { demand: 3 } : {} }); dialog(); },
  delprob(v) { drop(set().problems, v, "Problem", "settings"); },
  delcheck(v) { drop(set().checks, v, "Check-in", "settings"); },
  igoal(v, e, d, c) { const g = d.goals; g.includes(v) ? g.splice(g.indexOf(v), 1) : g.push(v); save(c); },
  addtool(v, e, d, c) { d.tools.push(v ? tool(v) : { id: uid(), name: "", use: "", dev: "", plan: "", cost: 0 }); save(c); },
  deltool(v, e, d, c) { drop(d.tools, v, "Tool", c); },
  addbud(v, e, d, c) { d.budget.push({ id: uid(), name: "", once: 0, month: 0 }); save(c); },
  delbud(v, e, d, c) { drop(d.budget, v, "Cost", c); },
  addcon(v, e, d, c) { ui.filter = "all"; const id = uid(); d.contacts.unshift({ id, name: "", how: "", stage: 0, has: "", date: "", note: "" }); save(c); return `i-contacts.@${id}.name`; },
  delcon(v, e, d, c) { drop(d.contacts, v, "Person", c); },
  addtest(v, e, d, c) { const id = uid(); d.tests.unshift({ id, what: "", result: "", learned: "" }); save(c); return `i-tests.@${id}.what`; },
  deltest(v, e, d, c) { drop(d.tests, v, "Test", c); },
  addweek(v, e, d, c) { d.weeks.push({ id: uid(), tasks: [{ id: uid(), t: "", d: false }] }); save(c); },
  delweek(v, e, d, c) { drop(d.weeks, v, "Week", c); },
  starter(v, e, d, c) { d.weeks = starter(); save(c); },
  addtask(v, e, d, c) { const id = uid(); d.weeks.find((w) => w.id === v).tasks.push({ id, t: "", d: false }); save(c); return "tt-" + id; },
  deltask(v, e, d, c) { const [w, t] = v.split("."); drop(d.weeks.find((x) => x.id === w).tasks, t, "Task", c); },
  copymsg(v) { copy($("#msg-" + v).value); return "skip"; },
  resetmsg(v, e, d, c) { delete d.msgs[v]; save(c); },
  copy(v, e) { copy(e.parentElement.querySelector("pre").textContent); return "skip"; },
  backup() { copy(JSON.stringify({ app: KEY, docs: S.docs })); return "skip"; },
  restore() {
    try {
      const b = JSON.parse(ui.paste); if (b.app !== KEY || !b.docs) throw 0;
      const good = Object.entries(b.docs).filter(([id, d]) => okId(id) && d && ["idea", "settings"].includes(d.kind) && (id === "settings") === (d.kind === "settings"));
      const before = {}; good.forEach(([id, d]) => { before[id] = S.docs[id]; S.docs[id] = clean(d); save(id); }); ui.paste = "";
      toast(`Added ${plural(good.filter(([id]) => id !== "settings").length, "idea")} from the backup`, () => { for (const id in before) { if (before[id]) S.docs[id] = before[id]; else delete S.docs[id]; save(id); } });
    } catch { toast("That is not a complete backup. Copy it again and paste all of it."); return "skip"; }
  },
  retry() { flush(); return "skip"; },
  undo() { const f = undo; undo = null; $("#toast").hidden = true; f?.(); }
};
const DIALOG = ["new", "close", "dgoal", "dscore", "toidea"];
document.addEventListener("click", (ev) => {
  const e = ev.target.closest("button[data-act]"); if (!e || (!S.ready && e.dataset.act !== "retry")) return;
  const a = e.dataset.act, focus = A[a](e.dataset.v, e, cur(), curId());
  if (DIALOG.includes(a) || focus === "skip") return;
  render(); if (focus) document.getElementById(focus)?.focus();
});
document.addEventListener("input", (ev) => {
  const e = ev.target, D = e.dataset, v = D.num !== undefined ? num(e.value) : e.value;
  if (D.u) return void put(ui, D.u, e.value);
  if (D.msg) { cur().msgs[D.msg] = e.value; return save(curId()); }
  if (e.type === "date" && e.value && !isDay(e.value)) return;
  if (D.s && !(e.type === "date" && !e.value) && put(set(), D.s, v)) { save("settings"); waiting = true; if (cur()) live(); }
  if (D.i && e.tagName !== "SELECT" && put(cur(), D.i, v)) { save(curId()); waiting = true; live(); if (e.closest(".week")) fit(); }
});
document.addEventListener("change", (ev) => {
  const e = ev.target, D = e.dataset, d = cur(), c = curId(), v = D.v;
  if (D.i && e.tagName === "SELECT") {
    const stage = D.i.endsWith(".stage"); put(d, D.i, stage ? +e.value : e.value);
    if (stage && +e.value) put(d, D.i.replace(/stage$/, "date"), today());
    save(c); return render();
  }
  if (D.act === "cur") ui.cur = e.value;
  else if (D.act === "scoring") ui.scoring = e.value;
  else if (D.act === "done") { d.done[v] = e.checked; save(c); }
  else if (D.act === "chan") { if (e.checked) d.channels.push({ id: v, note: "" }); else { const x = d.channels.find((y) => y.id === v), n = d.channels.indexOf(x); d.channels.splice(n, 1); if (x.note) toast("Channel turned off", () => { d.channels.splice(n, 0, x); save(c); }); } save(c); }
  else if (D.act === "task") { const [w, t] = v.split("."); d.weeks.find((x) => x.id === w).tasks.find((x) => x.id === t).d = e.checked; save(c); }
  else if (D.act === "pick") {
    let p = [...document.querySelectorAll("[data-act=pick]:checked")].map((x) => x.dataset.v);
    if (p.length > 3) { p = p.filter((x) => x !== v).slice(0, 2).concat(v); toast("You can compare 3 at a time"); }
    ui.pick = p;
  } else return;
  render();
});
document.addEventListener("submit", (ev) => {
  ev.preventDefault(); const k = ev.target.dataset.form;
  if (k === "prob") { if (!ui.prob.text.trim()) return; set().problems.push({ id: uid(), text: ui.prob.text.trim(), who: ui.prob.who.trim(), n: 1 }); ui.prob = { text: "", who: "" }; save("settings"); toast("Problem saved"); }
  if (k === "check") { const c = ui.chk; if (!num(c.money) && !num(c.posts) && !num(c.people) && !c.note?.trim()) return toast("Fill in at least one box first"); set().checks.push({ id: uid(), date: today(), money: num(c.money), posts: num(c.posts), people: num(c.people), note: c.note || "" }); ui.chk = {}; save("settings"); toast("Check-in saved"); }
  if (k === "idea") { const D = ui.draft; if (!D.name.trim()) return; const id = addIdea(clean({ ...D, name: D.name.trim(), kind: "idea", weeks: starter(), budget: [{ name: "Internet data", once: 0, month: 10 }], limit: 50 })); ui.scoring = id; ui.draft = null; dialog(); toast("Idea saved"); if (location.hash !== "#compare") { location.hash = "compare"; return; } }
  render();
});

function start(data) {
  if (data?.ui) ui = { ...ui, ...data.ui };
  open(); if (ui.draft) dialog();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ui }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}
