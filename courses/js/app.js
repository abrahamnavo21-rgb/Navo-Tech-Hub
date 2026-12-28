// Navo Courses: the screens. Addresses are #/, #/mine, #/course/<id> and #/course/<id>/<lesson>.
(function () {
  const Pack = window.CoursePack, Store = window.CourseStore;
  const $ = (id) => document.getElementById(id);
  const main = $("main");
  const state = { catalogue: [], catalogueError: false, saved: new Map(), progress: new Map(), busy: new Map(), q: "", subject: "" };

  // ---------- Small helpers ----------
  // Builds elements from text only, so nothing inside a course file can run as code.
  function el(tag, props = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") node.className = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (typeof v === "boolean") node[k] = v;
      else node.setAttribute(k, v);
    }
    node.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
    return node;
  }
  const rich = (text) => Pack.inline(text).map((p) => (p.mark ? el(p.mark === "bold" ? "strong" : "code", {}, p.text) : p.text));
  const size = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  let toastTimer;
  function toast(text) {
    clearTimeout(toastTimer);
    $("toast").textContent = text;
    toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 6000);
  }
  const listed = (id) => state.catalogue.find((c) => c.id === id);
  const results = (id) => state.progress.get(id)?.lessons || {};
  const doneCount = (c) => c.lessons.filter((l) => results(c.id)[l.id]?.done).length;
  const nextLesson = (c) => c.lessons.find((l) => !results(c.id)[l.id]?.done) || c.lessons[0];
  const lessonLink = (c, l) => `#/course/${c.id}/${l.id}`;
  const storageProblem = (e) => (e?.name === "QuotaExceededError"
    ? "There is not enough space on this device. Remove a course and try again."
    : "This browser could not save it. Private browsing can cause this.");

  // ---------- Download, add, share, remove ----------
  async function save(course) {
    await Store.saveCourse(course);
    state.saved.set(course.id, course);
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear courses when space is low
  }

  async function download(entry) {
    if (state.busy.has(entry.id)) return;
    state.busy.set(entry.id, 0);
    refresh();
    let message;
    try {
      const res = await fetch(entry.file, { cache: "no-cache" });
      if (!res.ok) throw new Error("The course file could not be found.");
      const reader = res.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        if (got > Pack.MAX_BYTES) { reader.cancel(); throw new Error("The course file is too large."); }
        state.busy.set(entry.id, Math.min(1, got / entry.bytes));
        document.querySelectorAll(`progress[data-id="${entry.id}"]`).forEach((p) => { p.value = state.busy.get(entry.id); });
      }
      const course = Pack.parse(await new Blob(parts).text());
      if (course.id !== entry.id) throw new Error("The course file does not match the library.");
      await save(course).catch((e) => { throw new Error(storageProblem(e)); });
      message = `"${course.title}" is ready to use without internet.`;
    } catch (e) {
      message = e instanceof TypeError ? "The download stopped. Check your connection and try again." : e.message;
    }
    state.busy.delete(entry.id);
    refresh();
    toast(message);
  }

  async function addFile(file) {
    try {
      if (file.size > Pack.MAX_BYTES) throw new Error("The course file is too large.");
      const course = Pack.parse(await file.text());
      const old = state.saved.get(course.id);
      if (old && !confirm(`You already have "${old.title}" (version ${old.version}). Replace it with version ${course.version} from this file?`)) return;
      await save(course).catch((e) => { throw new Error(storageProblem(e)); });
      if (location.hash === `#/course/${course.id}`) render(); else location.hash = `#/course/${course.id}`;
      toast(`"${course.title}" was added.`);
    } catch (e) { toast(e.message); }
  }

  // A .txt file, because phones let you share those through Bluetooth, Quick Share and WhatsApp.
  async function share(course) {
    const file = new File([JSON.stringify(course)], `${course.id}.navo-course.txt`, { type: "text/plain" });
    if (navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file], title: course.title }); }
      catch (e) { if (e.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(file);
    el("a", { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast("Course file saved. Copy it to another device and add it there.");
  }

  async function remove(course) {
    if (!confirm(`Remove "${course.title}" from this device? Your progress is kept.`)) return;
    try {
      await Store.removeCourse(course.id);
      state.saved.delete(course.id);
      if (!listed(course.id)) location.hash = "#/mine";
      render();
      toast(`"${course.title}" was removed.`);
    } catch { toast("The course could not be removed. Try again."); }
  }

  async function record(course, lesson, result) {
    const all = { ...results(course.id) };
    const old = all[lesson.id] || {};
    all[lesson.id] = { done: true, best: result === undefined ? old.best : Math.max(result, old.best ?? 0) };
    const row = { id: course.id, lessons: all };
    state.progress.set(course.id, row);
    await Store.saveProgress(row).catch((e) => toast(storageProblem(e)));
  }

  // ---------- Pieces used on several screens ----------
  function downloadButton(entry, label = "Download", extra = "main") {
    if (state.busy.has(entry.id)) {
      return el("label", { class: "meter small" }, "Downloading…", el("progress", { max: "1", value: String(state.busy.get(entry.id)), "data-id": entry.id }));
    }
    return el("button", { class: `btn ${extra}`, type: "button", "aria-label": `${label} ${entry.title}, ${size(entry.bytes)}`, onclick: () => download(entry) }, `${label} (${size(entry.bytes)})`);
  }
  const updateFor = (course) => { const e = listed(course.id); return e && e.version > course.version ? e : null; };
  function meter(course) {
    const done = doneCount(course), all = course.lessons.length;
    return el("label", { class: "meter small" }, `${done} of ${plural(all, "lesson")} finished`, el("progress", { max: String(all), value: String(done) }));
  }
  function continueButton(course) {
    const done = doneCount(course);
    const label = done === 0 ? "Start" : done === course.lessons.length ? "Read again" : "Continue";
    return el("a", { class: "btn main", href: lessonLink(course, nextLesson(course)), "aria-label": `${label} ${course.title}` }, label);
  }
  const addButton = () => el("button", { class: "btn", type: "button", onclick: () => $("file").click() }, "Add a course file");

  // ---------- Screens ----------
  function library() {
    const list = el("div");
    const subjects = [...new Set(state.catalogue.map((c) => c.subject))].sort();
    if (!subjects.includes(state.subject)) state.subject = "";

    function fill() {
      const found = state.catalogue.filter((c) => (!state.subject || c.subject === state.subject)
        && Pack.matches([c.title, c.subject, c.summary, ...c.lessons].join(" "), state.q));
      const inside = [...state.saved.values()].filter((c) => !state.subject || c.subject === state.subject)
        .flatMap((c) => Pack.searchLessons(c, state.q).map((r) => ({ c, ...r })));
      list.replaceChildren(...[
        found.length > 0 && el("ul", { class: "list" }, found.map((c) => {
          const mine = state.saved.get(c.id);
          return el("li", {},
            el("h2", {}, el("a", { href: `#/course/${c.id}` }, c.title)),
            el("p", { class: "soft small" }, `${c.subject}, ${c.level.toLowerCase()}, ${plural(c.lessons.length, "lesson")}`),
            el("p", {}, c.summary),
            el("div", { class: "row" }, mine ? [continueButton(mine), el("span", { class: "state done" }, "Downloaded")] : downloadButton(c)));
        })),
        inside.length > 0 && el("section", { class: "section" },
          el("h2", {}, "Inside your downloaded courses"),
          el("ul", { class: "list" }, inside.map(({ c, lesson, snippet }) => el("li", {},
            el("h3", {}, el("a", { href: lessonLink(c, lesson) }, lesson.title)),
            el("p", { class: "soft small" }, c.title),
            el("p", {}, snippet))))),
        !found.length && !inside.length && el("p", {}, state.catalogue.length ? "Nothing matches. Try a different word or choose all subjects."
          : state.catalogueError ? "The library could not be loaded. Connect to the internet and open this page again. Courses you already have are under My courses."
            : "There are no courses in the library yet."),
      ].filter(Boolean));
    }
    fill();
    return el("div", {},
      el("div", { class: "head" }, el("h1", {}, "Download once. Study without internet."),
        el("p", { class: "soft" }, "Choose a course while you are online. Its lessons and quizzes stay on this device.")),
      state.catalogue.length > 0 && el("div", { class: "find" },
        el("label", {}, "Search", el("input", { id: "q", type: "search", value: state.q, autocomplete: "off", oninput: (e) => { state.q = e.target.value; fill(); } })),
        el("label", {}, "Subject", el("select", { id: "subject", onchange: (e) => { state.subject = e.target.value; fill(); } },
          el("option", { value: "" }, "All subjects"), subjects.map((s) => el("option", { value: s, selected: s === state.subject }, s))))),
      list);
  }

  function mine() {
    const courses = [...state.saved.values()].sort((a, b) => a.title.localeCompare(b.title));
    return el("div", {},
      el("div", { class: "head" }, el("h1", {}, "My courses"),
        !courses.length && el("p", {}, "You have no courses on this device yet. Download one from the ", el("a", { href: "#/" }, "library"), ", or add a file that someone shared with you.")),
      courses.length > 0 && el("ul", { class: "list" }, courses.map((c) => {
        const update = updateFor(c);
        return el("li", {}, el("h2", {}, el("a", { href: `#/course/${c.id}` }, c.title)), meter(c),
          el("div", { class: "row" }, continueButton(c), update && downloadButton(update, "Update", "")));
      })),
      el("section", { class: "section" }, el("h2", {}, "Get a course without internet"),
        el("p", {}, "Ask someone who has the course to open it and press Share course file. They can send it by Bluetooth, memory card or USB. Then add the file here."),
        el("div", {}, addButton())));
  }

  function courseScreen(id) {
    const saved = state.saved.get(id), entry = listed(id), c = saved || entry;
    if (!c) return missing("This course is not on this device or in the library.");
    const update = saved && updateFor(saved);
    return el("div", {},
      el("a", { class: "back", href: saved ? "#/mine" : "#/" }, saved ? "Back to my courses" : "Back to the library"),
      el("div", { class: "head" }, el("h1", {}, c.title), el("p", {}, c.summary)),
      saved && meter(saved),
      el("div", { class: "row", style: "margin-block:1rem 2rem" }, saved ? [continueButton(saved), update && downloadButton(update, "Update", "")] : downloadButton(entry)),
      el("h2", { style: "margin-bottom:.75rem" }, "Lessons"),
      el("ol", { class: "lessons" }, c.lessons.map((l, i) => {
        const r = saved && results(id)[l.id];
        const inner = [el("span", { class: "num" }, String(i + 1)), el("span", { class: "name" }, saved ? l.title : l),
          r?.done ? el("span", { class: "state done" }, l.quiz.length && r.best !== undefined ? `Finished, quiz ${Math.round(r.best * 100)}%` : "Finished") : ""];
        return el("li", {}, saved ? el("a", { href: lessonLink(saved, l) }, inner) : el("div", {}, inner));
      })),
      el("section", { class: "section" }, el("h2", {}, "About this course"),
        el("dl", {}, [["Level", c.level], ["Author", c.author], ["Source", c.source], ["Licence", c.licence], ["Version", String(c.version)]]
          .flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, Pack.links(v).map((p) => (p.url ? el("a", { href: p.url, target: "_blank", rel: "noopener" }, p.text) : p.text)))]))),
      saved && el("section", { class: "section" }, el("h2", {}, "On this device"),
        el("div", { class: "row" },
          el("button", { class: "btn", type: "button", onclick: () => share(saved) }, "Share course file"),
          el("button", { class: "link", type: "button", onclick: () => remove(saved) }, "Remove from this device"))));
  }

  function block(b) {
    const cells = (tag, row) => el("tr", {}, row.map((c) => el(tag, {}, rich(c))));
    switch (b.type) {
      case "heading": return el("h2", {}, rich(b.text));
      case "code": return el("pre", { tabindex: "0" }, el("code", {}, b.text));
      case "list": return el("ul", {}, b.items.map((i) => el("li", {}, rich(i))));
      case "steps": return el("ol", {}, b.items.map((i) => el("li", {}, rich(i))));
      case "table": return el("div", { class: "scroll", tabindex: "0" }, el("table", {}, el("thead", {}, cells("th", b.head)), el("tbody", {}, b.rows.map((r) => cells("td", r)))));
      default: return el("p", {}, rich(b.text));
    }
  }

  function quizForm(course, lesson) {
    const message = el("p", { role: "status" });
    const check = el("button", { class: "btn main", type: "submit" }, "Check answers");
    const form = el("form", { class: "quiz", novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const picked = lesson.quiz.map((q, i) => form.querySelector(`input[name="q${i}"]:checked`));
      const left = picked.filter((p) => !p).length;
      if (left) {
        message.textContent = `Answer every question first. ${left} left.`;
        form.querySelector(`input[name="q${picked.indexOf(null)}"]`).focus();
        return;
      }
      let right = 0;
      lesson.quiz.forEach((q, i) => {
        const chosen = Number(picked[i].value);
        if (chosen === q.answer) right++;
        const set = form.querySelectorAll("fieldset")[i];
        set.disabled = true;
        set.querySelectorAll(".opt").forEach((o, n) => {
          if (n === q.answer) { o.classList.add("right"); o.append(el("b", {}, chosen === n ? "Correct" : "Correct answer")); }
          else if (n === chosen) { o.classList.add("wrong"); o.append(el("b", {}, "Your answer")); }
        });
        if (q.why) set.append(el("p", { class: "why" }, rich(q.why)));
      });
      record(course, lesson, right / lesson.quiz.length);
      message.textContent = `You got ${right} of ${lesson.quiz.length} right. This lesson is marked as finished.`;
      const again = el("button", { class: "btn", type: "button", onclick: () => { const f = quizForm(course, lesson); form.replaceWith(f); f.querySelector("input").focus(); } }, "Try the quiz again");
      check.replaceWith(again);
      again.focus({ preventScroll: true });
    } },
    el("h2", {}, "Check what you learned"),
    lesson.quiz.map((q, i) => el("fieldset", {}, el("legend", {}, `${i + 1}. `, rich(q.question)),
      q.code && el("pre", { tabindex: "0" }, el("code", {}, q.code)),
      q.options.map((o, n) => el("label", { class: "opt" }, el("input", { type: "radio", name: `q${i}`, value: String(n) }), el("span", {}, rich(o)))))),
    el("div", { class: "row" }, check, message));
    return form;
  }

  function lessonScreen(id, lessonId) {
    const course = state.saved.get(id);
    if (!course) return courseScreen(id);
    const i = course.lessons.findIndex((l) => l.id === lessonId);
    if (i < 0) return missing("This lesson is not in the course.");
    const lesson = course.lessons[i], next = course.lessons[i + 1];
    const finish = () => el("button", { class: "btn main", type: "button", onclick: async (e) => { const b = e.target; await record(course, lesson); b.replaceWith(el("span", { class: "state done" }, "Finished")); } }, "Mark as finished");
    return el("article", { class: "reader" },
      el("a", { class: "back", href: `#/course/${id}` }, `Back to ${course.title}`),
      el("p", { class: "soft small" }, `Lesson ${i + 1} of ${course.lessons.length}`),
      el("h1", {}, lesson.title),
      el("div", { class: "text" }, Pack.blocks(lesson.body).map(block)),
      lesson.quiz.length ? quizForm(course, lesson) : results(id)[lesson.id]?.done ? el("p", { class: "state done" }, "Finished") : finish(),
      el("nav", { class: "row nextbar", "aria-label": "Lessons" },
        i > 0 ? el("a", { class: "btn", href: lessonLink(course, course.lessons[i - 1]) }, "Previous lesson") : el("span"),
        next ? el("a", { class: "btn", href: lessonLink(course, next) }, `Next: ${next.title}`) : el("a", { class: "btn", href: `#/course/${id}` }, "Back to the course")));
  }

  const missing = (text) => el("div", {}, el("div", { class: "head" }, el("h1", {}, "Not found"), el("p", {}, text)), el("a", { class: "btn", href: "#/" }, "Go to the library"));

  // ---------- Navigation ----------
  function render() {
    const [page, id, lesson] = location.hash.replace(/^#\/?/, "").split("/");
    const screen = page === "mine" ? mine() : page === "course" ? (lesson ? lessonScreen(id, lesson) : courseScreen(id)) : page ? missing("There is nothing at this address.") : library();
    main.replaceChildren(screen);
    const tab = page === "mine" || (page === "course" && state.saved.has(id)) ? "mine" : "library";
    document.querySelectorAll("[data-tab]").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", page === "course" ? "true" : "page") : a.removeAttribute("aria-current")));
    const h1 = main.querySelector("h1").textContent;
    document.title = page ? `${h1} | Navo Courses` : "Navo Courses | Study without internet";
  }
  // Redraws after a download, without losing quiz answers or the place of someone typing.
  function refresh() {
    if (main.querySelector(".reader")) return;
    const active = document.activeElement, id = active?.id, inside = main.contains(active);
    const caret = id === "q" ? active.selectionStart : 0;
    render();
    if (id === "q" && $("q")) { $("q").focus({ preventScroll: true }); $("q").setSelectionRange(caret, caret); }
    else if (inside) main.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); });
  $("skip").addEventListener("click", () => main.focus());
  $("file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) addFile(f); });

  const online = () => { $("offline").hidden = navigator.onLine; };
  window.addEventListener("online", async () => { online(); if (state.catalogueError) { await loadCatalogue(); refresh(); } });
  window.addEventListener("offline", online);

  let installEvent;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; $("install").hidden = false; });
  window.addEventListener("appinstalled", () => { $("install").hidden = true; });
  $("install").addEventListener("click", () => { $("install").hidden = true; installEvent?.prompt(); });

  async function loadCatalogue() {
    try {
      const res = await fetch("catalogue.json");
      if (!res.ok) throw new Error();
      state.catalogue = (await res.json()).courses;
      state.catalogueError = false;
    } catch { state.catalogueError = true; }
  }

  async function start() {
    online();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    const saved = Promise.all([Store.courses(), Store.progress()]).then(([courses, progress]) => {
      courses.forEach((c) => state.saved.set(c.id, c));
      progress.forEach((p) => state.progress.set(p.id, p));
    }).catch((e) => toast(storageProblem(e)));
    await Promise.all([saved, loadCatalogue()]);
    render();
    document.documentElement.dataset.ready = "true";
  }
  start();
})();
