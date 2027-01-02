// =========================================================================
// NAVO FEES: THE SCREEN
// =========================================================================
// Shows the school's records and saves them in this browser only.
// Nothing is sent to any server. The money rules are in ledger.js.

(function () {
  const L = globalThis.NavoLedger;
  const KEY = "navo-fees-v1";
  const BACKUP_KEY = "navo-fees-last-backup";
  const $ = (id) => document.getElementById(id);
  const view = $("view"), dialog = $("dialog");

  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };

  let school = null, sample = false, tab = "today", search = "", raw = null;

  // ---------- Saving ----------
  function load() {
    raw = localStorage.getItem(KEY);
    school = raw ? L.readBackup(raw) : null;
  }
  // Make a change to a copy, save it, and only then show it.
  // If saving fails, the screen still matches what is stored.
  function change(fn) {
    if (!sample && localStorage.getItem(KEY) !== raw) {
      load();
      dialog.close();
      render();
      const message = "The records were changed in another tab. They are up to date now, please try again.";
      toast(message);
      throw new Error(message);
    }
    const copy = structuredClone(school);
    const result = fn(copy);
    if (!sample) {
      const text = JSON.stringify(copy);
      try { localStorage.setItem(KEY, text); }
      catch { throw new Error("This phone could not save the change. Free some space, then try again."); }
      raw = text;
    }
    school = copy;
    return result;
  }
  const find = (s, id) => s.students.find((x) => x.id === id);

  // ---------- Building the page ----------
  // Text is always added as text, never as HTML, so names can't break the page.
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (k === "class") node.className = v;
      else if (k === "value") node.value = v;
      else node.setAttribute(k, v === true ? "" : v);
    }
    node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }
  const button = (text, onclick, cls = "btn btn-ghost btn-small") => el("button", { type: "button", class: cls, onclick }, text);
  const cash = (cents) => L.money(cents, school.currency);
  let toastTimer;
  function toast(text) {
    $("toast").textContent = text;
    // Shown as a popover so it appears above an open dialog too.
    if ($("toast").matches(":popover-open")) $("toast").hidePopover();
    $("toast").showPopover();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").hidePopover(), 5000);
  }
  const attempt = (fn) => { try { fn(); } catch (e) { toast(e.message); } };

  function field(label, input, hint) {
    input.id = "f-" + input.name;
    if (hint) input.setAttribute("aria-describedby", input.id + "-hint");
    return el("div", { class: "field" }, el("label", { for: input.id }, label), input, hint && el("p", { class: "hint", id: input.id + "-hint" }, hint));
  }
  const input = (name, props) => el("input", { name, autocomplete: "off", ...props });
  function select(name, options, chosen) {
    const s = el("select", { name }, Object.entries(options).map(([v, t]) => el("option", { value: v }, t)));
    if (chosen) s.value = chosen;
    return s;
  }
  function form(parts, submitText, onsubmit) {
    const error = el("p", { class: "form-error", role: "alert" });
    return el("form", {
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        error.textContent = "";
        try { onsubmit(Object.fromEntries(new FormData(e.target))); }
        catch (err) { error.textContent = err.message; }
      },
    }, parts, error, el("button", { class: "btn btn-block", type: "submit" }, submitText));
  }
  function open(title, ...content) {
    dialog.replaceChildren(
      el("div", { class: "dialog-top" }, el("h2", { id: "dialog-title" }, title), button("Close", () => dialog.close())), ...content.flat(Infinity).filter(Boolean));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  const need = (v, message) => { if (!String(v || "").trim()) throw new Error(message); return v.trim(); };
  const needMoney = (v) => { const m = L.parseMoney(v); if (!m) throw new Error("Write the amount as a number, for example 1500."); return m; };
  const needTerm = (d) => {
    if (!L.isDate(d.start) || !L.isDate(d.end)) throw new Error("Choose the first and last day of the term.");
    if (d.end <= d.start) throw new Error("The last day must be after the first day.");
    if (L.daysBetween(d.start, d.end) > 366) throw new Error("A term can't be longer than a year.");
  };

  // ---------- First visit ----------
  function welcome() {
    view.replaceChildren(
      el("section", { class: "welcome" },
        el("h1", {}, "Keep every child in class, and still collect the fees"),
        el("p", { class: "lead" }, "Many parents earn day by day but are asked to pay all at once. Navo Fees splits school fees into small payments, records each one, and shows you who needs a kind reminder."),
        el("div", { class: "hero-actions" },
          button("Try the sample school", () => { school = L.sampleSchool(today()); sample = true; tab = "today"; render(); }, "btn"),
          button("Set up my school", setup, "btn btn-ghost")),
        el("ul", { class: "facts" },
          el("li", {}, el("strong", {}, "Parents pay your school directly. "), "Cash, MTN MoMo, Orange Money or bank. Navo Fees never holds your money."),
          el("li", {}, el("strong", {}, "Works without internet. "), "After the first visit it opens offline."),
          el("li", {}, el("strong", {}, "Records stay on your phone or computer. "), "They are not sent to us. They are not shared between devices, so keep a backup file.")),
        el("p", {}, "Already have a backup file? ", restoreButton())));
  }
  const termFields = (d) => [
    field("Name of this term", input("term", { value: d.term, placeholder: "Semester 1, 2026/2027", maxlength: 60 })),
    el("div", { class: "pair" }, field("First day", input("start", { type: "date", value: d.start })), field("Last day", input("end", { type: "date", value: d.end }))),
  ];
  function setup() {
    open("Set up your school", form([
      field("School name", input("name", { maxlength: 80 })),
      field("Currency for fees", select("currency", { LRD: "Liberian dollars (L$)", USD: "US dollars (US$)" }), "You can still accept payments in the other currency. This can't be changed later."),
      termFields({}),
      field("How should parents pay?", input("payTo", { maxlength: 200, placeholder: "MTN MoMo 0880 000 000 (school name)" }), "This goes in reminders. Check the number carefully."),
    ], "Create my school", (d) => {
      need(d.name, "Write the school's name."); need(d.term, "Write a name for this term."); needTerm(d);
      const created = L.newSchool({ ...d, name: d.name.trim(), term: d.term.trim(), payTo: d.payTo.trim() });
      const before = school;
      school = created; sample = false; raw = localStorage.getItem(KEY);
      try { change(() => {}); } catch (e) { school = before; throw e; }
      navigator.storage?.persist?.(); // ask the browser not to clear the records
      tab = "students"; dialog.close(); render();
    }));
  }

  // ---------- Main screen ----------
  function render() {
    if (!school) return welcome();
    const tabs = { today: "Today", students: "Students", school: "School" };
    view.replaceChildren(
      sample ? el("div", { class: "notice" }, el("p", {}, "This is a sample school with invented people. Nothing you do here is saved."),
        button("Leave the sample", () => { sample = false; school = null; attempt(load); render(); })) : "",
      el("div", { class: "head" }, el("h1", {}, school.name), el("p", {}, school.term)),
      el("nav", { class: "tabs", "aria-label": "Navo Fees" }, Object.entries(tabs).map(([id, text]) =>
        el("button", { type: "button", "aria-current": tab === id ? "page" : null, onclick: () => { tab = id; render(); } }, text))),
      ...{ today: todayTab, students: studentsTab, school: schoolTab }[tab]());
  }

  function todayTab() {
    const now = today(), sum = L.summary(school, now);
    if (!school.students.length) return [el("div", { class: "empty" }, el("p", {}, "Add your students to begin."), button("Add students", () => { tab = "students"; render(); }, "btn"))];
    const all = school.students.map((s) => ({ s, st: L.standing(s, now) }));
    const late = all.filter((x) => x.st.state === "late").sort((a, b) => b.st.daysLate - a.st.daysLate || b.st.behind - a.st.behind);
    const soon = all.filter((x) => x.st.state === "ontrack" && x.st.next && x.st.next.due <= L.addDays(now, 7)).sort((a, b) => (a.st.next.due < b.st.next.due ? -1 : 1));
    const percent = sum.fees ? Math.min(100, Math.floor(sum.collected / sum.fees * 100)) : 0;
    const got = Object.values(sum.today);
    return [
      backupNudge(),
      el("section", { class: "totals", "aria-label": "This term" },
        el("div", {}, el("p", {}, "Collected this term"), el("strong", {}, cash(sum.collected)), el("p", {}, `${percent}% of ${cash(sum.fees)}`),
          el("progress", { max: 100, value: percent, "aria-label": "Share of fees collected" })),
        el("div", {}, el("p", {}, "Behind plan"), el("strong", {}, cash(sum.behind)), el("p", {}, `${sum.late} ${sum.late === 1 ? "family" : "families"} to talk to`)),
        el("div", {}, el("p", {}, "Received today"), got.length
          ? el("ul", {}, got.map((g) => el("li", {}, el("span", {}, g.method), el("strong", {}, L.money(g.amount, g.currency)))))
          : el("p", {}, "Nothing yet"))),
      el("h2", {}, "Talk to these families"),
      late.length ? el("ul", { class: "people" }, late.map(person)) : el("p", { class: "empty" }, "Every family is up to date."),
      el("h2", {}, "Due in the next 7 days"),
      soon.length ? el("ul", { class: "people" }, soon.map(person)) : el("p", { class: "empty" }, "Nothing is due this week."),
    ];
  }

  function statusText({ state, daysLate, next, balance }) {
    if (state === "paid") return balance < 0 ? `Paid, ${cash(-balance)} credit` : "Paid in full";
    if (state === "late") return `${cash(next.amount)} is ${daysLate} ${daysLate === 1 ? "day" : "days"} late`;
    return next ? `${cash(next.amount)} due ${L.niceDate(next.due)}` : "On track";
  }
  function person({ s, st }) {
    return el("li", { class: "person" },
      el("div", { class: "who" },
        el("button", { type: "button", class: "name", onclick: () => studentDialog(s.id) }, s.name),
        el("p", {}, [s.cls, s.guardian].filter(Boolean).join(", ")),
        el("p", { class: "status " + st.state }, statusText(st)),
        s.reminded && st.state !== "paid" ? el("p", { class: "hint" }, s.reminded === today() ? "Reminded today" : `Last reminded ${L.niceDate(s.reminded)}`) : null),
      el("div", { class: "actions" },
        button("Record payment", () => paymentDialog(s.id), "btn btn-small"),
        st.state !== "paid" ? button("Remind", () => remindDialog(s.id)) : null));
  }

  function studentsTab() {
    const list = el("div");
    const show = () => {
      const q = search.trim().toLowerCase();
      const found = school.students.filter((s) => [s.name, s.cls, s.guardian].join(" ").toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
      list.replaceChildren(
        found.length ? el("ul", { class: "people" }, found.slice(0, 100).map((s) => person({ s, st: L.standing(s, today()) }))) :
          el("p", { class: "empty" }, school.students.length ? "No student matches that search." : "No students yet. Add them one by one, or paste a list from Excel."),
        found.length > 100 ? el("p", { class: "hint" }, `Showing 100 of ${found.length}. Search to find the others.`) : "");
    };
    show();
    return [
      el("div", { class: "bar" }, button("Add a student", addDialog, "btn btn-small"), button("Paste a list", listDialog)),
      el("label", { class: "sr-only", for: "search" }, "Search students"),
      el("input", { id: "search", type: "search", placeholder: "Search by name, class or parent", value: search, oninput: (e) => { search = e.target.value; show(); } }),
      list,
    ];
  }

  // ---------- Students ----------
  const rhythmField = (chosen) => field("How will this family pay?", select("rhythm", L.RHYTHMS, chosen || "monthly"), "Choose what matches how the parent earns.");
  function addDialog() {
    open("Add a student", form([
      field("Student's full name", input("name", { maxlength: 80 })),
      field("Class", input("cls", { maxlength: 40 })),
      field("Parent or guardian", input("guardian", { maxlength: 80 })),
      field("Parent's phone", input("phone", { type: "tel", maxlength: 20, placeholder: "0886 000 000" })),
      field(`Fee for the term (${L.SYMBOL[school.currency]})`, input("fee", { inputmode: "decimal" })),
      rhythmField(),
    ], "Add student", (d) => {
      need(d.name, "Write the student's name.");
      if (d.phone.trim() && !L.intlPhone(d.phone)) throw new Error("Check the phone number.");
      const fee = needMoney(d.fee);
      const s = change((sc) => L.addStudent(sc, { ...d, fee }, today()));
      render(); studentDialog(s.id); toast(`${s.name} added.`);
    }));
  }
  function listDialog() {
    open("Paste a list of students",
      el("p", {}, "Copy the rows from Excel and paste them here. Use five columns: student, class, parent, phone, fee."),
      form([
        field("Students", el("textarea", { name: "list", rows: 8, placeholder: "Mary Kollie, Grade 4, Ruth Kollie, 0886000000, 12000" })),
        rhythmField(),
      ], "Add these students", (d) => {
        const { rows, problems } = L.readList(d.list);
        if (problems.length) throw new Error(problems.slice(0, 5).join(" ") + " Nothing was added yet.");
        if (!rows.length) throw new Error("Paste at least one student.");
        change((sc) => rows.forEach((r) => L.addStudent(sc, { ...r, rhythm: d.rhythm }, today())));
        dialog.close(); render(); toast(`${rows.length} ${rows.length === 1 ? "student" : "students"} added.`);
      }));
  }

  function studentDialog(id) {
    const s = find(school, id), st = L.standing(s, today());
    let covered = st.paid;
    const plan = s.plan.map((p) => {
      const done = covered >= p.amount;
      const text = done ? "Paid" : covered > 0 ? `${cash(p.amount - covered)} left` : p.due < today() ? "Late" : "To pay";
      covered = Math.max(0, covered - p.amount);
      return el("tr", {}, el("td", {}, L.niceDate(p.due)), el("td", { class: "num" }, cash(p.amount)), el("td", {}, text));
    });
    const paymentRow = (p, live) => el("li", { class: p.cancelled ? "cancelled" : "" },
      el("div", {}, el("strong", {}, cash(p.amount)), ` ${p.method}, ${L.niceDate(p.date)}`,
        el("p", { class: "hint" }, `Receipt ${p.receipt}${p.ref ? `, ref ${p.ref}` : ""}${p.term ? `, ${p.term}` : ""}${p.cancelled ? `. Cancelled: ${p.cancelled.reason}` : ""}`)),
      live && !p.cancelled ? el("div", { class: "actions" }, button("Receipt", () => receiptDialog(id, p.receipt)), button("Cancel payment", () => cancelDialog(id, p.receipt))) : null);
    const payments = s.payments.slice().reverse().map((p) => paymentRow(p, true)).concat((s.past || []).slice().reverse().map((p) => paymentRow(p, false)));
    open(s.name,
      el("p", {}, [s.cls, s.guardian, s.phone].filter(Boolean).join(", ")),
      el("p", { class: "status " + st.state }, statusText(st)),
      el("p", {}, `Paid ${cash(st.paid)} of ${cash(s.fee)}. Balance ${cash(Math.max(0, st.balance))}.`),
      s.carried > 0 ? el("p", { class: "hint" }, `Includes ${cash(s.carried)} from last term.`) : s.carried < 0 ? el("p", { class: "hint" }, `${cash(-s.carried)} credit from last term was used.`) : null,
      s.credit > 0 ? el("p", { class: "hint" }, `${cash(s.credit)} of credit is left over. Agree with the parent how to return it.`) : null,
      el("div", { class: "bar" }, button("Record payment", () => paymentDialog(id), "btn btn-small"),
        st.state !== "paid" ? [button("Remind", () => remindDialog(id)), button("Change plan", () => planDialog(id))] : null,
        button("Edit details", () => editDialog(id))),
      plan.length ? [el("h3", {}, "Payment plan"), el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, "Due"), el("th", { class: "num" }, "Amount"), el("th", {}, "Status"))), el("tbody", {}, plan))] : null,
      payments.length ? [el("h3", {}, "Payments"), el("ul", { class: "payments" }, payments)] : null);
  }

  function editDialog(id) {
    const s = find(school, id);
    open("Edit details", form([
      field("Student's full name", input("name", { value: s.name, maxlength: 80 })),
      field("Class", input("cls", { value: s.cls, maxlength: 40 })),
      field("Parent or guardian", input("guardian", { value: s.guardian, maxlength: 80 })),
      field("Parent's phone", input("phone", { type: "tel", value: s.phone, maxlength: 20 })),
      field(`Fee for a normal term (${L.SYMBOL[school.currency]})`, input("fee", { value: s.termFee / 100, inputmode: "decimal" }), "Changing the fee makes a new plan for what is still owed."),
    ], "Save", (d) => {
      need(d.name, "Write the student's name.");
      if (d.phone.trim() && !L.intlPhone(d.phone)) throw new Error("Check the phone number.");
      const fee = needMoney(d.fee), now = today();
      change((sc) => {
        const x = find(sc, id);
        Object.assign(x, { name: d.name.trim(), cls: d.cls.trim(), guardian: d.guardian.trim(), phone: d.phone.trim() });
        if (fee !== x.termFee) {
          const total = fee + (x.carried || 0);
          x.termFee = fee; x.fee = Math.max(0, total); x.credit = Math.max(0, -total);
          L.changePlan(x, planOptions(sc, x.rhythm, now), now);
        }
      });
      render(); studentDialog(id);
    }),
    s.payments.length || (s.past || []).length ? el("p", { class: "hint" }, "This student has payments, so the record is kept.") :
      button("Remove this student", () => attempt(() => {
        change((sc) => { sc.students = sc.students.filter((x) => x.id !== id); });
        dialog.close(); render(); toast(`${s.name} removed.`);
      }), "btn btn-ghost btn-small danger"));
  }
  const planOptions = (sc, rhythm, start) => ({ rhythm, start: start > sc.start ? start : sc.start, end: sc.end > start ? sc.end : start, currency: sc.currency });

  function planDialog(id) {
    const s = find(school, id), st = L.standing(s, today());
    const preview = el("p", { class: "preview", "aria-live": "polite" });
    const f = form([
      el("p", {}, `${cash(st.balance)} is still owed. Agree new dates with the parent.`),
      rhythmField(s.rhythm),
      field("First payment on", input("start", { type: "date", value: today(), min: today() })),
      field("Finish by", input("end", { type: "date", value: school.end > today() ? school.end : L.addDays(today(), 28) })),
      preview,
    ], "Save new plan", (d) => {
      const o = read(d);
      change((sc) => L.changePlan(find(sc, id), o, today()));
      render(); studentDialog(id); toast("New plan saved.");
    });
    function read(d) {
      if (!L.isDate(d.start) || !L.isDate(d.end)) throw new Error("Choose both dates.");
      if (d.start < today()) throw new Error("The first payment can't be in the past.");
      if (d.end < d.start) throw new Error("The finish date must be after the first payment.");
      return { rhythm: d.rhythm, start: d.start, end: d.end, currency: school.currency };
    }
    const update = () => {
      try {
        const p = L.makePlan(st.balance, read(Object.fromEntries(new FormData(f))));
        preview.textContent = `${p.length} ${p.length === 1 ? "payment" : "payments"} of ${p.length > 1 ? "up to " : ""}${cash(p[0].amount)}, finishing ${L.niceDate(p[p.length - 1].due)}.`;
      } catch { preview.textContent = ""; }
    };
    f.addEventListener("input", update);
    open(`New plan for ${s.name}`, f);
    update();
  }

  // ---------- Payments ----------
  function paymentDialog(id) {
    const s = find(school, id), st = L.standing(s, today());
    const other = school.currency === "LRD" ? "USD" : "LRD";
    const rate = field("Rate: how many L$ for US$1?", input("rate", { inputmode: "decimal" }), "Use the rate you agreed with the parent.");
    rate.hidden = true;
    const currency = select("currency", { [school.currency]: L.SYMBOL[school.currency], [other]: L.SYMBOL[other] });
    currency.addEventListener("change", () => { rate.hidden = currency.value === school.currency; });
    open(`Payment for ${s.name}`, form([
      st.next ? el("p", {}, `Next payment: ${cash(st.next.amount)}. Full balance: ${cash(st.balance)}.`) : null,
      el("div", { class: "pair" }, field("Amount received", input("amount", { inputmode: "decimal" })), field("Currency", currency)),
      rate,
      field("How was it paid?", select("method", Object.fromEntries(L.METHODS.map((m) => [m, m])))),
      field("Transaction number", input("ref", { maxlength: 60 }), "Needed for mobile money and bank. First check that the money is in the school's account."),
      field("Date paid", input("date", { type: "date", value: today(), max: today() })),
    ], "Save payment", (d) => {
      let amount = needMoney(d.amount), received = null;
      if (d.date > today()) throw new Error("The payment date can't be in the future.");
      if (d.currency !== school.currency) {
        const r = L.parseMoney(d.rate);
        if (!r) throw new Error("Write the exchange rate, for example 185.");
        received = { amount, currency: d.currency, rate: r / 100 };
        amount = Math.round(school.currency === "LRD" ? amount * r / 100 : amount * 100 / r);
        if (amount < 1) throw new Error("That amount is too small.");
      }
      const p = change((sc) => L.recordPayment(sc, find(sc, id), { ...d, amount, received }));
      render(); receiptDialog(id, p.receipt); toast("Payment saved.");
    }));
  }

  // Opens WhatsApp or the SMS app with the message ready. The user presses send.
  function sendLinks(s, text, onsend) {
    const n = L.intlPhone(s.phone);
    const copy = button("Copy message", async () => {
      try { await navigator.clipboard.writeText(text); toast("Copied."); onsend?.(); }
      catch { toast("Your browser didn't allow copying. Select the text and copy it."); }
    });
    if (!n) return el("div", {}, el("p", { class: "hint" }, sample ? "The sample school has no phone numbers." : "Add the parent's phone number to send this by WhatsApp or SMS."), el("div", { class: "bar" }, copy));
    const link = (text2, href) => el("a", { class: "btn btn-small", href, target: "_blank", rel: "noopener", onclick: () => onsend?.() }, text2);
    return el("div", { class: "bar" }, link("Send on WhatsApp", `https://wa.me/${n}?text=${encodeURIComponent(text)}`), link("Send by SMS", `sms:+${n}?body=${encodeURIComponent(text)}`), copy);
  }
  function remindDialog(id) {
    const s = find(school, id), text = L.reminder(school, s, today());
    if (!text) return;
    open(`Remind ${s.guardian || "the parent"}`,
      s.reminded === today() ? el("p", { class: "hint" }, "You already reminded this family today.") : null,
      el("p", { class: "letter" }, text),
      sendLinks(s, text, () => attempt(() => { change((sc) => { find(sc, id).reminded = today(); }); render(); })),
      button("Agree a new plan instead", () => planDialog(id)));
  }
  function receiptDialog(id, receipt) {
    const s = find(school, id), p = s.payments.find((x) => x.receipt === receipt);
    const text = L.receiptText(school, s, p, today());
    open("Receipt", el("p", { class: "letter" }, text), sendLinks(s, text),
      el("div", { class: "bar" }, button("Print", () => { $("print").textContent = text; window.print(); }), button("Student record", () => studentDialog(id))));
  }
  function cancelDialog(id, receipt) {
    open("Cancel a payment", el("p", {}, "The payment stays in the record, marked as cancelled."),
      form([field("Why is it being cancelled?", input("reason", { maxlength: 200 }))], "Cancel this payment", (d) => {
        change((sc) => L.cancelPayment(find(sc, id), receipt, d.reason, today()));
        render(); studentDialog(id);
      }));
  }

  // ---------- School tab ----------
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    el("a", { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function backup() {
    download(`navo-fees-backup-${today()}.json`, JSON.stringify(school), "application/json");
    if (!sample) localStorage.setItem(BACKUP_KEY, today());
    render(); toast("Backup file made. Keep a copy off this phone.");
  }
  function backupNudge() {
    if (sample) return "";
    const last = localStorage.getItem(BACKUP_KEY);
    if (last && L.daysBetween(last, today()) < 7) return "";
    return el("div", { class: "notice" }, el("p", {}, last ? "Your last backup is more than a week old." : "You have no backup yet. If this phone is lost, the records are lost too."), button("Back up now", backup));
  }
  function restoreButton() {
    const file = el("input", { type: "file", accept: ".json,application/json", hidden: true, "aria-label": "Backup file" });
    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      const text = await file.files[0].text();
      file.value = "";
      attempt(() => {
        const d = L.readBackup(text);
        const use = () => attempt(() => {
          const clean = JSON.stringify(d);
          localStorage.setItem(KEY, clean);
          raw = clean; school = d; sample = false; dialog.close(); render(); toast("Backup restored.");
        });
        if (!localStorage.getItem(KEY)) return use();
        open("Replace the records on this device?",
          el("p", {}, `The backup has ${d.students.length} students from ${d.name}. It will replace everything saved here now.`),
          button("Replace with the backup", use, "btn btn-small"));
      });
    });
    return el("span", {}, file, button("Restore a backup", () => file.click()));
  }
  function schoolTab() {
    return [
      el("section", { class: "panel" }, el("h2", {}, "Backup"), el("p", {}, "Records are only on this device. Make a backup every week and send it to yourself. It contains families' details, so keep it private."),
        el("div", { class: "bar" }, button("Back up now", backup, "btn btn-small"), restoreButton(),
          button("Download for Excel", () => download(`fees-${today()}.csv`, "\ufeff" + L.toCsv(school, today()), "text/csv")))),
      el("section", { class: "panel" }, el("h2", {}, "School details"), form([
        field("School name", input("name", { value: school.name, maxlength: 80 })),
        field("How should parents pay?", input("payTo", { value: school.payTo, maxlength: 200 }), "This goes in every reminder. Check the number carefully."),
      ], "Save details", (d) => {
        need(d.name, "Write the school's name.");
        change((sc) => { sc.name = d.name.trim(); sc.payTo = d.payTo.trim(); });
        render(); toast("Details saved.");
      })),
      el("section", { class: "panel" }, el("h2", {}, "New term"), el("p", {}, "Starts new plans for every student. Unpaid balances move to the new term and old payments are kept. Back up first."),
        button("Start a new term", () => open("Start a new term", form(termFields({ start: L.addDays(school.end, 1) }), "Start new term", (d) => {
          need(d.term, "Write a name for this term."); needTerm(d);
          if (d.start <= school.start) throw new Error("The new term must start after the current one.");
          change((sc) => L.newTerm(sc, { ...d, term: d.term.trim() }));
          tab = "today"; dialog.close(); render(); toast("New term started.");
        })))),
    ];
  }

  // ---------- Start ----------
  // Another tab saved something: show it, unless the user is in the middle of a form.
  addEventListener("storage", (e) => {
    if (e.key === KEY && !sample && !dialog.open) attempt(() => { load(); render(); });
  });
  try { load(); render(); }
  catch {
    // Never overwrite records that can't be read: let the user save them first.
    view.replaceChildren(el("h1", {}, "Your records could not be opened"),
      el("p", {}, "Nothing has been deleted. Save the file below and send us a message, or restore a backup."),
      el("div", { class: "bar" }, button("Save the file", () => download("navo-fees-problem.json", raw || "", "application/json"), "btn btn-small"), restoreButton()));
  }
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
