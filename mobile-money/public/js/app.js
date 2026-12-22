// The phone app. Each screen is one function that fills <main>.
(() => {
  const $ = (id) => document.getElementById(id);
  const save = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const LANGS = Object.keys(LANGUAGES);
  let lang = [save.get("lang"), ...navigator.languages.map((l) => l.slice(0, 2)), "en"].find((l) => LANGS.includes(l));
  let config, me, wallet, screenId = 0;

  // ---------- Small helpers ----------
  const t = (key, info = {}) => (WORDS[key]?.[LANGS.indexOf(lang)] ?? key).replace(/\{(\w+)\}/g, (_, k) => info[k]);

  // Builds an element. Text is always added as plain text, never as HTML.
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === false || v === null) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== "list") el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  }
  const ICONS = {
    send: "M5 19 19 5M9 5h10v10", request: "M19 5 5 19M15 19H5V9", deposit: "M12 5v14M5 12h14", withdraw: "M12 4v11M7 11l5 5 5-5M5 20h14",
    convert: "M4 8h15l-4-4M20 16H5l4 4", home: "M4 11l8-7 8 7v9H4z", history: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
    profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0", done: "M5 13l5 5L19 7", failed: "M6 6l12 12M18 6 6 18",
  };
  function icon(name) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", ICONS[name]); svg.append(path);
    return svg;
  }
  const ltr = (text) => h("bdi", { dir: "ltr" }, text);
  const moneyText = (minor, currency) => {
    const digits = config.currencies[currency];
    return new Intl.NumberFormat(lang, { style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: digits, maximumFractionDigits: digits })
      .format(minor / 10 ** digits);
  };
  const money = (minor, currency) => h("bdi", {}, moneyText(minor, currency));
  const when = (ms) => new Date(ms).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" });
  const currencyName = (c) => { try { return new Intl.DisplayNames(lang, { type: "currency" }).of(c); } catch { return c; } };
  const countryName = (c) => { try { return new Intl.DisplayNames(lang, { type: "region" }).of(c); } catch { return c; } };

  let toastTimer;
  function toast(text) {
    $("toast").textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 4000);
  }

  async function api(path, body) {
    let res, data;
    try {
      res = await fetch(`api/${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json", "X-App": "1" }, body: JSON.stringify(body) } : {});
      data = await res.json();
    } catch { throw { code: "offline" }; }
    if (res.ok) return data;
    if (data.error === "signed_out" || data.error === "frozen") {
      if (me) { me = null; welcome(); toast(t(`e_${data.error}`)); }
    }
    throw { code: data.error, info: data.info };
  }
  function errorText({ code, info = {} }) {
    if (info.usd) info = { usd: moneyText(info.usd * 100, "USD") };
    return WORDS[`e_${code}`] ? t(`e_${code}`, info) : t("e_server");
  }

  function show(tab, ...content) {
    screenId++;
    $("app").replaceChildren(...content.flat(2).filter(Boolean));
    $("tabs").hidden = !me;
    $("tabs").replaceChildren(...[["home", home], ["history", history], ["profile", profile]].map(([name, go]) =>
      h("button", { type: "button", onclick: go, "aria-current": tab === name ? "page" : null }, icon(name), t(name))));
    window.scrollTo(0, 0);
    $("app").focus({ preventScroll: true });
  }
  // Loads data, then draws; shows a retry button if there is no connection.
  async function load(getData, draw) {
    const id = ++screenId;
    try { const data = await getData(); if (id === screenId) draw(data); }
    catch (e) {
      if (!e.code) throw e;
      if (id === screenId) show(null, h("p", { className: "error", role: "alert" }, errorText(e)), h("button", { className: "main", onclick: () => load(getData, draw) }, t("retry")));
    }
  }
  const backButton = (go) => h("button", { type: "button", className: "text", onclick: go }, t("back"));

  // A form that shows errors, and cannot be sent twice at once.
  function form(fields, submitText, onSubmit) {
    const error = h("p", { className: "error", role: "alert" });
    const button = h("button", { className: "main" }, submitText);
    return h("form", { className: "stack", noValidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true; error.textContent = "";
      try { await onSubmit(Object.fromEntries(new FormData(e.target))); }
      catch (err) { if (!err.code) throw err; error.textContent = errorText(err); }
      finally { button.disabled = false; }
    } }, fields, error, button);
  }
  const field = (label, input, hint) => h("label", {}, h("span", {}, label, hint ? h("small", {}, ` · ${hint}`) : null), input);
  const pinField = (name, label, auto, hint) => field(label,
    h("input", { name, className: "pin", type: "password", inputMode: "numeric", maxLength: 6, autocomplete: auto, required: true }), hint);
  const amountField = (currency) => field(currency ? `${t("amount")} (${currency})` : t("amount"),
    h("input", { name: "amount", className: "amount", inputMode: "decimal", autocomplete: "off", placeholder: "0", dir: "ltr" }));
  const noteField = () => field(t("note"), h("input", { name: "note", maxLength: 100, autocomplete: "off" }));
  const select = (name, options, value, onchange) => h("select", { name, onchange: onchange && ((e) => onchange(e.target.value)) },
    options.map(([v, text]) => h("option", { value: v, selected: v === value }, text)));
  const walletSelect = (name, value, change) => select(name, me.wallets.map((w) => [w.currency, `${w.currency} · ${moneyText(w.balance, w.currency)}`]), value, change);

  // Country list plus phone box. Used for signing in and for finding people.
  function phoneFields(startCountry) {
    const code = h("span");
    const setCode = (c) => { code.textContent = "+" + config.countries.find((x) => x.code === c).dial; };
    const list = config.countries.map((c) => [c.code, countryName(c.code)]).sort((a, b) => a[1].localeCompare(b[1], lang));
    setCode(startCountry);
    return [
      field(t("country"), select("country", list, startCountry, setCode)),
      field(t("phone"), h("div", { className: "phone" }, code, h("input", { name: "phone", type: "tel", autocomplete: me ? "off" : "tel-national" }))),
    ];
  }
  function guessCountry() {
    const known = (c) => config.countries.some((x) => x.code === c);
    const region = navigator.languages.map((l) => l.split("-").at(-1)).find((r) => /^[A-Z]{2}$/.test(r) && known(r));
    return [save.get("country"), region, "LR"].find(known) || config.countries[0].code;
  }
  const languageField = (redraw) => field(t("language"), select("lang", Object.entries(LANGUAGES), lang, (l) => { save.set("lang", l); setLanguage(l); redraw(); }));
  function setLanguage(l) {
    lang = l;
    document.documentElement.lang = l;
    document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
    $("test-banner").textContent = t("testMode");
  }

  // ---------- Signing in ----------
  function welcome() {
    show(null,
      h("div", { className: "brand" }, h("img", { src: "icons/icon.svg", alt: "" }), config.appName),
      h("h1", {}, t("welcome")),
      h("div", { className: "stack" },
        h("button", { className: "main", onclick: () => account(true) }, t("createAccount")),
        h("button", { className: "wide", onclick: () => account(false) }, t("signIn")),
        languageField(welcome)));
  }
  function account(isNew) {
    show(null, backButton(welcome), h("h1", {}, t(isNew ? "createAccount" : "signIn")), form([
      isNew && field(t("fullName"), h("input", { name: "name", maxLength: 60, autocomplete: "name" })),
      ...phoneFields(guessCountry()),
      pinField("pin", t("pin"), isNew ? "new-password" : "current-password", isNew && t("pinHint")),
    ], t(isNew ? "createAccount" : "signIn"), async (data) => {
      await api(isNew ? "register" : "login", data);
      save.set("country", data.country);
      await home();
    }));
  }

  // ---------- Home ----------
  const refresh = async () => { me = await api("me"); };
  const home = () => load(refresh, () => {
    if (!me.wallets.some((w) => w.currency === wallet)) wallet = me.user.currency;
    const total = h("p", { className: "total" });
    const pick = (c) => { wallet = c; total.replaceChildren(money(me.wallets.find((w) => w.currency === c).balance, c)); };
    pick(wallet);
    show("home",
      h("section", { className: "balance" },
        h("div", { className: "row between" }, h("span", {}, t("balance")),
          h("select", { "aria-label": t("wallet"), onchange: (e) => pick(e.target.value) },
            me.wallets.map((w) => h("option", { value: w.currency, selected: w.currency === wallet }, w.currency)))),
        total),
      h("div", { className: "actions" }, [["send", () => findPerson("send")], ["request", () => findPerson("request")], ["deposit", () => outside("deposit")],
        ["withdraw", () => outside("withdraw")], ["convert", exchange]].map(([name, go]) => h("button", { type: "button", onclick: go }, icon(name), t(name)))),
      me.requests.length > 0 && h("h2", {}, t("requests")),
      me.requests.map((r) => h("div", { className: "panel stack" },
        h("div", {}, h("strong", {}, r.name), h("div", { className: "muted" }, ltr(r.phone)), r.note && h("div", {}, r.note)),
        h("strong", {}, money(r.amount, r.currency)),
        h("div", { className: "row" },
          h("button", { className: "main grow", onclick: () => payRequest(r) }, t("pay")),
          h("button", { className: "grow", onclick: async () => { try { await api("decline", { id: r.id }); home(); } catch (e) { toast(errorText(e)); } } }, t("decline"))))),
      h("h2", {}, t("recent")),
      me.recent.length ? list(me.recent, home) : h("p", { className: "muted" }, t("noActivity")));
  });

  const list = (items, back) => h("ul", { className: "list" }, items.map((x) => h("li", {}, h("button", { type: "button", className: "item", onclick: () => receipt(x, back) },
    h("span", {}, x.other?.name || t(x.type), h("div", { className: "muted" }, `${t(x.type)} · ${when(x.created)}`), x.status !== "done" && h("div", { className: x.status }, t(x.status))),
    x.status === "failed" ? h("s", {}, ltr(moneyText(x.amount, x.currency))) :
    ["received", "deposit"].includes(x.type) ? h("span", { className: "plus" }, ltr(`+${moneyText(x.receive, x.receiveCurrency)}`)) : h("span", {}, ltr(`−${moneyText(x.total, x.currency)}`))))));

  const history = () => load(() => api("history"), ({ items }) => {
    const box = h("div");
    const more = h("button", { className: "wide", onclick: async () => {
      more.disabled = true;
      try { add((await api(`history?before=${last}`)).items); } catch (e) { toast(errorText(e)); }
      more.disabled = false;
    } }, t("loadMore"));
    let last;
    const add = (page) => { last = page.at(-1)?.id; if (page.length) box.append(list(page, history)); more.hidden = page.length < 20; };
    add(items);
    show("history", h("h1", {}, t("history")), items.length ? box : h("p", { className: "muted" }, t("noActivity")), more);
  });

  // ---------- Paying ----------
  function findPerson(kind) {
    show(null, backButton(home), h("h1", {}, t(kind)), form(phoneFields(me.user.country), t("next"), async (data) => {
      const person = await api("lookup", data);
      const who = h("div", { className: "panel" }, h("strong", {}, person.name), h("div", { className: "muted" }, ltr(person.phone)));
      if (kind === "request") {
        show(null, backButton(() => findPerson(kind)), h("h1", {}, t("request")), h("div", { className: "stack" }, who, form([field(t("wallet"), walletSelect("currency", wallet)), amountField(), noteField()], t("request"), async (d) => {
          await api("requests", { ...d, to: person.phone });
          await home(); toast(t("requestSent"));
        })));
      } else {
        const page = () => show(null, backButton(() => findPerson(kind)), h("h1", {}, t("send")), h("div", { className: "stack" }, who,
          form([field(t("from"), walletSelect("currency", wallet)), amountField(), noteField()], t("next"), (d) => review({ ...d, type: "send", to: person.phone }, page))));
        page();
      }
    }));
  }
  function payRequest(r) {
    const page = () => show(null, backButton(home), h("h1", {}, t("pay")), h("div", { className: "stack" },
      h("div", { className: "panel" }, h("strong", {}, r.name), h("div", { className: "muted" }, ltr(r.phone)), money(r.amount, r.currency)),
      form([field(t("from"), walletSelect("currency", wallet))], t("next"), (d) => review({ ...d, type: "send", requestId: r.id }, page))));
    page();
  }
  function outside(type) {
    const methods = ["mobile", "bank", "card", "cash"].filter((m) => type === "deposit" || m !== "card");
    show(null, backButton(home), h("h1", {}, t(type)), form([
      field(t("wallet"), walletSelect("currency", wallet)), amountField(),
      field(t("method"), select("method", methods.map((m) => [m, t(m)]), "mobile")),
    ], t("next"), (d) => review({ ...d, type }, () => outside(type))));
  }
  const allCurrencies = (except) => Object.keys(config.currencies).filter((c) => !except.includes(c)).map((c) => [c, `${c} · ${currencyName(c)}`]);
  function exchange() {
    const other = me.wallets.find((w) => w.currency !== wallet)?.currency || (wallet === "USD" ? "EUR" : "USD");
    show(null, backButton(home), h("h1", {}, t("convert")), form([
      field(t("from"), walletSelect("currency", wallet)), amountField(), field(t("to"), select("toCurrency", allCurrencies([]), other)),
    ], t("next"), (d) => review({ ...d, type: "convert" }, exchange)));
  }

  // Shows the exact cost first. The same onceKey is sent on every retry, so
  // the server can tell a retry from a new payment.
  async function review(order, back) {
    const q = await api("quote", order);
    const onceKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const rows = [
      q.recipient && [t("to"), [q.recipient.name, h("br"), ltr(q.recipient.phone)]],
      order.method && [t("method"), t(order.method)],
      [t("amount"), money(q.amount, q.currency)],
      [t("fee"), money(q.fee, q.currency)],
      [t("total"), money(q.total, q.currency)],
      q.type !== "withdraw" && [t(q.type === "send" ? "theyGet" : "youGet"), money(q.receive, q.receiveCurrency)],
      order.note && [t("note"), order.note],
    ];
    const needsPin = q.type === "send" || q.type === "withdraw";
    show(null, backButton(back), h("h1", {}, t("check")), h("div", { className: "stack" }, details(rows),
      form([needsPin && pinField("pin", t("pin"), "off")], t("confirm"), async ({ pin }) => {
        const done = await api("pay", { ...order, pin, onceKey, total: q.total, receive: q.receive });
        wallet = q.type === "convert" ? q.receiveCurrency : q.currency;
        receipt(done, home, true);
      })));
  }
  const details = (rows) => h("dl", { className: "panel" }, rows.filter(Boolean).map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));

  function receipt(x, back, isNew) {
    const rows = [
      x.other && [t(x.type === "received" ? "from" : "to"), [x.other.name, h("br"), ltr(x.other.phone)]],
      x.method && [t("method"), t(x.method)],
      x.fee !== undefined && [t("fee"), money(x.fee, x.currency)],
      x.total !== undefined && [t("total"), money(x.total, x.currency)],
      x.type !== "withdraw" && [t(x.type === "send" ? "theyGet" : "youGet"), money(x.receive, x.receiveCurrency)],
      x.note && [t("note"), x.note], [t("date"), when(x.created)], [t("reference"), ltr(x.ref)],
    ];
    const share = async () => {
      const text = [`${config.appName} · ${t("receipt")} (${t("testMode")})`, t(x.type), ...(x.status === "done" ? [] : [t(x.status)]), ...rows.filter(Boolean).map(([k, v]) =>
        `${k}: ${[v].flat().map((p) => (typeof p === "string" ? p : p.textContent || " ")).join("")}`)].join("\n");
      try {
        if (navigator.share) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); toast(t("copied")); }
      } catch { /* the person closed the share menu */ }
    };
    const mark = x.status === "waiting" ? "history" : x.status;
    show(null, (isNew || x.status !== "done") && h("div", { className: `done ${x.status}` }, icon(mark)),
      h("h1", { className: "center" }, x.status !== "done" ? t(x.status) : isNew ? t("success") : t(x.type)),
      x.status !== "done" && h("p", { className: "center", role: "status" }, t(`${x.status}Hint`)),
      h("div", { className: "stack" }, details(rows), h("button", { className: "wide", onclick: share }, t("share")),
        h("button", { className: "main", onclick: back }, t(isNew ? "home" : "back"))));
    // While waiting, ask every 3 seconds until there is an answer or the person leaves.
    if (x.status !== "waiting") return;
    const id = screenId;
    const look = async () => {
      if (id !== screenId) return;
      let now = x;
      try { now = await api(`transaction?id=${x.id}`); } catch { /* no signal: try again */ }
      if (id !== screenId) return;
      if (now.status === "waiting") setTimeout(look, 3000); else receipt(now, back, isNew);
    };
    setTimeout(look, 3000);
  }

  // ---------- Profile ----------
  function profile() {
    show("profile", h("h1", {}, me.user.name), h("p", { className: "muted" }, ltr(me.user.phone), ` · ${countryName(me.user.country)}`),
      languageField(profile),
      h("h2", {}, t("newWallet")), form([select("currency", allCurrencies(me.wallets.map((w) => w.currency)), "USD")], t("newWallet"), async (d) => {
        await api("wallets", d); wallet = d.currency; await home();
      }),
      h("h2", {}, t("changePin")), form([pinField("oldPin", t("pin"), "current-password"), pinField("newPin", t("newPin"), "new-password")], t("changePin"), async (d) => {
        await api("pin", d); profile(); toast(t("pinChanged"));
      }),
      h("div", { className: "stack", style: "margin-top:28px" },
        me.user.role === "admin" && h("button", { className: "wide", onclick: () => admin() }, "Admin"),
        h("button", { className: "wide danger", onclick: async () => { try { await api("logout", {}); me = null; welcome(); } catch (e) { toast(errorText(e)); } } }, t("signOut"))));
  }

  // The admin page is for staff, so it is in English only.
  const admin = (search = "") => load(() => api(`admin/summary?q=${encodeURIComponent(search)}`), (s) => {
    const act = (path, body) => async () => { try { await api(path, body); admin(search); } catch (e) { toast(errorText(e)); } };
    const rate = h("input", { name: "rate", inputMode: "decimal", dir: "ltr", value: s.rates[me.user.currency] });
    show("profile", backButton(profile), h("h1", {}, "Admin"),
      details([["Accounts", String(s.users)], ["Transactions", String(s.payments)], ["Waiting for a network", String(s.waiting)],
        ["MTN test area", `Add money: ${s.mtn.deposit ? "connected" : "simulated"}. Withdraw: ${s.mtn.withdraw ? "connected" : "simulated"}.`],
        ["Ledger check", h("span", { className: s.ledgerOk ? "plus" : "error" }, s.ledgerOk ? "Balances match" : "PROBLEM: stop and investigate")]]),
      s.failures.length > 0 && [h("h2", {}, "Latest failed payments"), details(s.failures.map((f) => [f.ref, `${f.type}: ${f.reason}`]))],
      h("h2", {}, "Money held for customers, and fees earned"),
      details(s.totals.map((x) => [x.currency, [money(x.held, x.currency), h("br"), "Fees ", money(x.fees, x.currency)]])),
      h("h2", {}, "Exchange rates (one US dollar buys)"),
      form([select("currency", allCurrencies(["USD"]), me.user.currency, (c) => { rate.value = s.rates[c]; }), rate], "Save rate", async (d) => {
        await api("admin/rate", d); toast("Rate saved"); admin(search);
      }),
      h("h2", {}, "Accounts"),
      form([h("input", { name: "q", type: "search", "aria-label": "Name or phone", placeholder: "Name or phone", value: search })], "Search", async ({ q }) => admin(q)),
      h("ul", { className: "list" }, s.people.map((p) => h("li", { className: "row between", style: "padding:10px 0" },
        h("span", {}, p.name, h("div", { className: "muted" }, ltr(p.phone), ` · ${countryName(p.country)}`)),
        p.role === "admin" ? "Admin" : h("button", { onclick: act("admin/status", { id: p.id, status: p.status === "active" ? "frozen" : "active" }) }, p.status === "active" ? "Freeze" : "Unfreeze")))));
  });

  // ---------- Start ----------
  setLanguage(lang);
  load(async () => {
    config = await api("config");
    document.title = config.appName;
    try { await refresh(); } catch (e) { if (e.code !== "signed_out") throw e; }
  }, () => (me ? home() : welcome()));
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
