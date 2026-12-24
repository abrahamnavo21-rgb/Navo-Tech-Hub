// =========================================================================
// NAVO FEES: THE RULES
// =========================================================================
// All the money and date rules live here, away from the screen (js/app.js),
// so they can be tested on their own (tests/fees.test.js).
//
// Money is kept in whole cents, so nothing is lost to rounding.
// Dates are text like "2027-01-31", which sort correctly as they are.

(function (root) {
  const SYMBOL = { LRD: "L$", USD: "US$" };
  const ROUND_TO = { LRD: 5000, USD: 100 }; // instalments are multiples of L$50 or US$1
  const METHODS = ["Cash", "MTN MoMo", "Orange Money", "Bank"];
  const RHYTHMS = { weekly: "Every week", fortnight: "Every 2 weeks", monthly: "Every month", full: "All at once" };
  const DAY = 86400000;

  // ---------- Money ----------
  function parseMoney(text) {
    const t = String(text).replace(/L\$|US\$|LRD|USD|\$|\s/gi, "");
    // Commas are allowed only where thousands go: "1,500" yes, "1,50" no.
    if (!/^(\d{1,9}|\d{1,3}(,\d{3}){1,2})(\.\d{1,2})?$/.test(t)) return null;
    const cents = Math.round(Number(t.replace(/,/g, "")) * 100);
    return cents > 0 ? cents : null;
  }
  function money(cents, currency) {
    const value = Math.abs(cents) / 100;
    const digits = Number.isInteger(value) ? 0 : 2;
    return (cents < 0 ? "-" : "") + SYMBOL[currency] +
      value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  // ---------- Dates ----------
  const toDate = (iso) => new Date(iso + "T00:00:00Z");
  const toIso = (d) => d.toISOString().slice(0, 10);
  const isDate = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(toDate(v)) && toIso(toDate(v)) === v;
  const addDays = (iso, n) => toIso(new Date(+toDate(iso) + n * DAY));
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY);
  function addMonths(iso, n) {
    const [y, m, d] = iso.split("-").map(Number);
    const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate(); // 31 January + 1 month = 28 February
    return toIso(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
  }
  const niceDate = (iso) => toDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  // ---------- Payment plans ----------
  function makePlan(total, { rhythm, start, end, currency }) {
    if (total <= 0) return [];
    const dates = [start];
    if (rhythm !== "full") {
      for (let i = 1; i < 60; i++) {
        const next = rhythm === "monthly" ? addMonths(start, i) : addDays(start, i * (rhythm === "weekly" ? 7 : 14));
        if (next > end) break;
        dates.push(next);
      }
    }
    const unit = ROUND_TO[currency];
    const each = Math.ceil(total / dates.length / unit) * unit;
    const plan = [];
    let left = total;
    for (const due of dates) {
      if (left <= 0) break;
      const amount = Math.min(each, left);
      plan.push({ due, amount });
      left -= amount;
    }
    return plan;
  }

  const livePayments = (s) => s.payments.filter((p) => !p.cancelled);
  const paidSoFar = (s) => livePayments(s).reduce((sum, p) => sum + p.amount, 0);

  // Spread what is still owed over new dates. What has been paid stays settled.
  function changePlan(student, options, today) {
    const paid = Math.min(paidSoFar(student), student.fee);
    const settled = paid > 0 ? [{ due: today, amount: paid }] : [];
    student.plan = settled.concat(makePlan(student.fee - paid, options));
    student.rhythm = options.rhythm;
  }

  // Where one student stands today.
  function standing(student, today) {
    const paid = paidSoFar(student);
    const balance = student.fee - paid;
    let total = 0, next = null, dueNow = 0;
    for (const step of student.plan) {
      total += step.amount;
      if (step.due <= today) dueNow = total;
      if (!next && total > paid) next = { due: step.due, amount: total - paid };
    }
    const daysLate = next ? Math.max(0, daysBetween(next.due, today)) : 0;
    const behind = Math.max(0, dueNow - paid);
    const state = balance <= 0 ? "paid" : daysLate > 0 ? "late" : "ontrack";
    return { paid, balance, next, daysLate, behind, state };
  }

  // ---------- Recording payments ----------
  const cleanRef = (ref) => String(ref || "").replace(/\s/g, "").toUpperCase();

  // The same MoMo or bank reference must never count twice.
  function findReference(school, ref) {
    const wanted = cleanRef(ref);
    if (!wanted) return null;
    for (const s of school.students) {
      const p = livePayments(s).concat(s.past || []).find((x) => !x.cancelled && cleanRef(x.ref) === wanted);
      if (p) return { student: s, payment: p };
    }
    return null;
  }

  function recordPayment(school, student, { amount, method, ref, date, received }) {
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter the amount paid.");
    if (!METHODS.includes(method)) throw new Error("Choose how it was paid.");
    if (!isDate(date)) throw new Error("Choose the date it was paid.");
    if (method !== "Cash" && !cleanRef(ref)) throw new Error("Enter the transaction number from the payment message or bank slip.");
    const used = findReference(school, ref);
    if (used) throw new Error(`This transaction number was already used for ${used.student.name} (receipt ${used.payment.receipt}).`);
    const payment = { receipt: school.nextReceipt++, amount, method, ref: String(ref || "").trim(), date };
    if (received) payment.received = received; // paid in the other currency
    student.payments.push(payment);
    return payment;
  }

  // Payments are cancelled with a reason, never deleted, so the record is complete.
  function cancelPayment(student, receipt, reason, today) {
    if (!String(reason || "").trim()) throw new Error("Write why this payment is being cancelled.");
    const p = student.payments.find((x) => x.receipt === receipt);
    if (!p || p.cancelled) throw new Error("This payment can't be cancelled.");
    p.cancelled = { reason: reason.trim(), date: today };
  }

  // ---------- Messages ----------
  // Liberian numbers are turned into the international form WhatsApp needs.
  function intlPhone(text) {
    const raw = String(text || "").trim();
    let n = raw.replace(/\D/g, "");
    if (n.startsWith("00")) n = n.slice(2);
    else if (!raw.startsWith("+") && !n.startsWith("231")) n = "231" + n.replace(/^0/, "");
    return n.length >= 10 && n.length <= 15 ? n : null;
  }
  const firstName = (name) => name.trim().split(/\s+/)[0];

  function reminder(school, student, today) {
    const { next, balance, daysLate } = standing(student, today);
    if (!next) return null;
    const c = school.currency;
    const when = daysLate > 0 ? `was due on ${niceDate(next.due)}` : next.due === today ? "is due today" : `is due on ${niceDate(next.due)}`;
    return [
      `Hello ${student.guardian || "parent"}, this is ${school.name}.`,
      `A school fee payment of ${money(next.amount, c)} for ${firstName(student.name)} ${when}. The full balance is ${money(balance, c)}.`,
      school.payTo ? `How to pay: ${school.payTo}` : "",
      "If this is hard right now, please talk to us and we will agree a new date. Thank you.",
    ].filter(Boolean).join("\n\n");
  }

  function receiptText(school, student, payment, today) {
    const { balance, next } = standing(student, today);
    const c = school.currency;
    const got = payment.received ? `${money(payment.received.amount, payment.received.currency)} (counted as ${money(payment.amount, c)})` : money(payment.amount, c);
    return [
      `${school.name}: receipt ${payment.receipt}`,
      `${student.name}, ${student.cls}`,
      `Received: ${got} on ${niceDate(payment.date)}, ${payment.method}${payment.ref ? ", ref " + payment.ref : ""}`,
      balance > 0 ? `Balance: ${money(balance, c)}` : balance < 0 ? `Paid in full, with ${money(-balance, c)} credit` : "Paid in full. Thank you.",
      next ? `Next payment: ${money(next.amount, c)} by ${niceDate(next.due)}` : "",
    ].filter(Boolean).join("\n");
  }

  // ---------- The school's numbers ----------
  function summary(school, today) {
    const out = { fees: 0, collected: 0, behind: 0, late: 0, today: {}, todayTotal: 0 };
    for (const s of school.students) {
      const st = standing(s, today);
      out.fees += s.fee;
      out.collected += st.paid;
      if (st.state === "late") { out.late++; out.behind += st.behind; }
      for (const p of livePayments(s)) {
        if (p.date !== today) continue;
        // Cash-up counts the money actually handed over, in its own currency.
        const got = p.received || { amount: p.amount, currency: school.currency };
        const key = `${p.method} (${got.currency})`;
        out.today[key] = out.today[key] || { method: p.method, currency: got.currency, amount: 0 };
        out.today[key].amount += got.amount;
        out.todayTotal += p.amount;
      }
    }
    return out;
  }

  // ---------- Students ----------
  function addStudent(school, { name, cls, guardian, phone, fee, rhythm }, today) {
    const start = today > school.start ? today : school.start;
    const end = school.end > start ? school.end : start;
    const student = {
      id: school.nextId++, name: name.trim(), cls: (cls || "").trim(), guardian: (guardian || "").trim(),
      phone: (phone || "").trim(), fee, termFee: fee, rhythm, payments: [], past: [],
      plan: makePlan(fee, { rhythm, start, end, currency: school.currency }),
    };
    school.students.push(student);
    return student;
  }

  // Rows copied from Excel or a CSV file: name, class, parent, phone, fee.
  function splitRow(line) {
    if (line.includes("\t")) return line.split("\t").map((v) => v.trim());
    const cells = [];
    let cell = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
      else if (ch === "," && !quoted) { cells.push(cell.trim()); cell = ""; }
      else cell += ch;
    }
    return cells.concat(cell.trim());
  }
  function readList(text) {
    const rows = [], problems = [];
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const cells = splitRow(line);
      if (i === 0 && /^(student|name|student name|full name)$/i.test(cells[0])) return; // heading row
      const [name, cls, guardian, phone, feeText] = cells;
      const fee = parseMoney(feeText || "");
      if (cells.length !== 5) problems.push(`Line ${i + 1}: needs 5 parts, but has ${cells.length}.`);
      else if (!name) problems.push(`Line ${i + 1}: the name is missing.`);
      else if (!fee) problems.push(`Line ${i + 1}: "${feeText}" is not a fee amount.`);
      else rows.push({ name, cls, guardian, phone, fee });
    });
    return { rows, problems };
  }

  // Unpaid balances (or credit) move into the new term; old payments are kept.
  function newTerm(school, { term, start, end }) {
    for (const s of school.students) {
      const carried = s.fee - paidSoFar(s);
      s.past = (s.past || []).concat(s.payments.map((p) => ({ ...p, term: school.term })));
      s.payments = [];
      s.carried = carried;
      s.fee = Math.max(0, s.termFee + carried);
      s.credit = Math.max(0, -(s.termFee + carried)); // credit bigger than a whole term's fee
      s.plan = makePlan(s.fee, { rhythm: s.rhythm, start, end, currency: school.currency });
      delete s.reminded;
    }
    Object.assign(school, { term, start, end });
  }

  // ---------- Files ----------
  function toCsv(school, today) {
    const cell = (v) => {
      let t = String(v);
      if (/^[=+\-@\t]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = "'" + t; // stop Excel running text as a formula
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const rows = [["Student", "Class", "Parent", "Phone", `Fee (${school.currency})`, "Paid", "Balance", "Days late", "Next payment due"]];
    for (const s of school.students) {
      const st = standing(s, today);
      rows.push([s.name, s.cls, s.guardian, s.phone, s.fee / 100, st.paid / 100, st.balance / 100, st.daysLate, st.next ? st.next.due : ""]);
    }
    return rows.map((r) => r.map(cell).join(",")).join("\r\n");
  }

  // Checks a backup file completely before it replaces anything.
  function readBackup(text) {
    let d;
    try { d = JSON.parse(text); } catch { throw new Error("This is not a Navo Fees backup file."); }
    const isStr = (v) => typeof v === "string";
    const whole = (v) => Number.isInteger(v) && v >= 0;
    const payOk = (p) => p && whole(p.receipt) && whole(p.amount) && METHODS.includes(p.method) && isStr(p.ref) && isDate(p.date) &&
      (!p.cancelled || isStr(p.cancelled.reason)) && (!p.received || (whole(p.received.amount) && p.received.currency in SYMBOL));
    const ok = d && d.app === "navo-fees" && isStr(d.name) && isStr(d.term) && isStr(d.payTo) && d.currency in SYMBOL &&
      isDate(d.start) && isDate(d.end) && whole(d.nextId) && whole(d.nextReceipt) && Array.isArray(d.students) &&
      d.students.every((s) => s && whole(s.id) && [s.name, s.cls, s.guardian, s.phone].every(isStr) && whole(s.fee) && whole(s.termFee) &&
        s.rhythm in RHYTHMS && Array.isArray(s.plan) && s.plan.every((p) => p && isDate(p.due) && whole(p.amount)) &&
        Array.isArray(s.payments) && s.payments.every(payOk) && Array.isArray(s.past) && s.past.every(payOk));
    if (!ok) throw new Error("This is not a complete Navo Fees backup file.");
    return d;
  }

  const newSchool = ({ name, currency, term, start, end, payTo }) =>
    ({ app: "navo-fees", name, currency, term, start, end, payTo: payTo || "", nextId: 1, nextReceipt: 1, students: [] });

  // ---------- Sample school (all names are invented) ----------
  function sampleSchool(today) {
    const start = addDays(today, -35), end = addDays(today, 56);
    const school = newSchool({ name: "Sample Hope School", currency: "LRD", term: "Sample term", start, end, payTo: "MTN MoMo 0880 000 000 (Sample Hope School)" });
    // name, class, parent, fee, rhythm, payments as [days ago, amount, method]
    [
      ["Amara Toe", "Grade 5", "Martha Toe", 14000, "weekly", [[34, 1000, "Cash"], [27, 1000, "MTN MoMo"], [20, 1000, "MTN MoMo"], [13, 1000, "MTN MoMo"], [6, 1000, "Cash"], [0, 1000, "MTN MoMo"]]],
      ["Emmanuel Kpadeh", "Grade 8", "Joseph Kpadeh", 18000, "monthly", [[33, 2000, "Cash"]]],
      ["Princess Sumo", "Grade 3", "Hawa Sumo", 12000, "weekly", [[34, 900, "Orange Money"], [28, 900, "Orange Money"]]],
      ["Samuel Flomo", "Grade 9", "Comfort Flomo", 18000, "fortnight", [[35, 2600, "Bank"], [20, 2600, "Bank"], [0, 2600, "Cash"]]],
      ["Blessing Weah", "Kindergarten", "Patience Weah", 9000, "full", [[30, 9000, "Bank"]]],
      ["Moses Zubah", "Grade 6", "Garmai Zubah", 14000, "fortnight", [[34, 2000, "Cash"], [21, 2000, "MTN MoMo"]]],
    ].forEach(([name, cls, guardian, fee, rhythm, paid]) => {
      const s = addStudent(school, { name, cls, guardian, phone: "", fee: fee * 100, rhythm }, start);
      paid.forEach(([ago, amount, method]) => recordPayment(school, s, {
        amount: amount * 100, method, date: addDays(today, -ago), ref: method === "Cash" ? "" : "SAMPLE" + school.nextReceipt,
      }));
    });
    return school;
  }

  root.NavoLedger = {
    SYMBOL, METHODS, RHYTHMS, parseMoney, money, isDate, addDays, addMonths, daysBetween, niceDate, makePlan, changePlan,
    paidSoFar, standing, findReference, recordPayment, cancelPayment, intlPhone, reminder, receiptText, summary,
    addStudent, readList, newTerm, toCsv, readBackup, newSchool, sampleSchool,
  };
})(globalThis);
