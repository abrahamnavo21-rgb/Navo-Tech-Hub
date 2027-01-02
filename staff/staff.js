/* Both Staff Desk pages: prices, the reminder example, and the request form. */
(function () {
  "use strict";
  const offer = window.STAFF_OFFER, site = window.SITE_CONFIG, DAY = 864e5;
  const $ = (s) => document.querySelector(s), all = (s) => document.querySelectorAll(s);

  all("[data-offer]").forEach((e) => { e.textContent = offer[e.dataset.offer]; });
  all("[data-phone]").forEach((e) => { e.textContent = site.phone; e.href = "tel:" + site.phone.replace(/[^\d+]/g, ""); });
  all("[data-whatsapp]").forEach((e) => {
    if (!offer.whatsapp) return;
    e.hidden = false;
    e.href = `https://wa.me/${offer.whatsapp}?text=${encodeURIComponent("Hello. Please show me Navo Staff Desk.")}`;
  });
  const print = $("#print");
  if (print) print.addEventListener("click", () => window.print());

  // ---------- the reminder example: the same days as staff-desk/staffdesk/rules.py ----------
  const REMIND = [60, 30, 14, 7, 1, 0];
  const midnight = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const show = (t) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const plural = (n) => `${n} day${n === 1 ? "" : "s"}`;
  function plan(expires, today) {
    const left = Math.round((expires - today) / DAY);
    // Like the app: a mark that has already gone by is sent at once, and older marks are skipped.
    const now = left < 0 ? null : Math.min(...REMIND.filter((n) => n >= left));
    const days = REMIND.filter((n) => left >= 0 && (n < left || n === now)).map((n) => ({ n, at: n === now ? today : expires - n * DAY, now: n === now }));
    return { left, status: left < 0 ? "expired" : left <= 60 ? "soon" : "valid", days };
  }
  window.StaffPlan = plan;
  const date = $("#expires");
  if (date) {
    const today = midnight(new Date());
    date.value = new Date(today + 45 * DAY).toISOString().slice(0, 10);
    const draw = () => {
      if (!date.value) return;
      const p = plan(Date.parse(date.value), today), list = $("#days");
      $("#left").textContent = p.left < 0 ? `This expired ${plural(-p.left)} ago.` : p.left === 0 ? "This expires today." : `${plural(p.left)} left.`;
      list.replaceChildren(...p.days.map((d) => {
        const li = document.createElement("li"), tag = document.createElement("span");
        tag.className = "tag " + (d.n === 0 ? "t-expired" : d.n <= 14 ? "t-soon" : "t-valid");
        tag.textContent = d.n === 0 ? "Last day" : d.now ? `${plural(p.left)} left` : `${plural(d.n)} before`;
        li.append(d.now ? "Today" : show(d.at), tag);
        return li;
      }));
      $("#after").textContent = p.left < 0 ? "Staff Desk would show it in red at the top of your list and send a reminder." : "If nobody renews it, reminders go on weekly for four weeks.";
    };
    date.addEventListener("input", draw);
    draw();
  }

  // ---------- the form ----------
  const form = $("#ask");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = form.querySelector(".status"), button = form.querySelector("button");
    const say = (text, kind) => { status.textContent = text; status.className = "status " + kind; };
    const data = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
    if (!data.name) { say("Please write your name.", "bad"); return form.elements.name.focus(); }
    if (!data.phone && !data.email) { say("Please give a phone number or an email, so we can answer.", "bad"); return form.elements.phone.focus(); }
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { say("Please check the email address.", "bad"); return form.elements.email.focus(); }
    if (!data.email) delete data.email;
    button.disabled = true;
    say("Sending…", "");
    try {
      const r = await fetch(site.formEndpoint, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ ...data, page: form.dataset.page, _subject: "Staff Desk: " + form.dataset.page }) });
      if (!r.ok) throw new Error(r.status);
      form.reset();
      say("Sent. Thank you. We will contact you to agree a time.", "ok");
    } catch {
      say(`It was not sent. Please call ${site.phone} or email ${site.email}.`, "bad");
    }
    button.disabled = false;
  });
})();
