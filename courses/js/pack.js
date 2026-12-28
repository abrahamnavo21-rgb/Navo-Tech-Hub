// The course file format: checking a file, turning lesson text into blocks, and searching.
// Used by the app in the browser, by tools/build.js, and by the tests.
(function (root) {
  const FORMAT = "navo-course";
  const MAX_BYTES = 50 * 1024 * 1024;
  const isText = (v) => typeof v === "string" && v.trim() !== "";
  const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

  // Course files can come from anyone, so check everything the app relies on.
  // Returns a clean copy that holds only known fields, or throws an Error with a readable message.
  function validate(data) {
    const need = (ok, what) => { if (!ok) throw new Error(what); };
    need(data && data.format === FORMAT, "This is not a Navo course file.");
    need(data.formatVersion === 1, "This course needs a newer version of the app.");
    need(typeof data.id === "string" && ID.test(data.id), "The course has no valid ID.");
    need(Number.isInteger(data.version) && data.version > 0, "The course has no valid version number.");
    const out = { format: FORMAT, formatVersion: 1, id: data.id, version: data.version };
    for (const key of ["title", "subject", "level", "summary", "author", "source", "licence"]) {
      need(isText(data[key]), `The course is missing its ${key}.`);
      out[key] = data[key];
    }
    need(Array.isArray(data.lessons) && data.lessons.length > 0, "The course has no lessons.");
    const seen = new Set();
    out.lessons = data.lessons.map((l, i) => {
      const at = `Lesson ${i + 1}`;
      need(l && typeof l.id === "string" && ID.test(l.id) && !seen.has(l.id), `${at} has no valid ID.`);
      seen.add(l.id);
      need(isText(l.title) && isText(l.body), `${at} is missing its title or text.`);
      need(l.quiz === undefined || Array.isArray(l.quiz), `${at} has a broken quiz.`);
      const quiz = (l.quiz || []).map((q) => {
        need(q && isText(q.question) && Array.isArray(q.options) && q.options.length > 1 && q.options.every(isText)
          && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length
          && [q.why, q.code].every((v) => v === undefined || typeof v === "string"), `${at} has a broken quiz.`);
        return { question: q.question, ...(q.code && { code: q.code }), options: [...q.options], answer: q.answer, why: q.why || "" };
      });
      return { id: l.id, title: l.title, body: l.body, quiz };
    });
    return out;
  }

  function parse(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error("This is not a Navo course file, or it is damaged."); }
    return validate(data);
  }

  // Lesson text -> [{type, ...}]. Supports ## headings, - and 1. lists, | tables |, ``` code ``` and paragraphs.
  function blocks(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    const take = (i, re) => { let j = i; while (j < lines.length && re.test(lines[j])) j++; return j; };
    for (let i = 0; i < lines.length;) {
      const line = lines[i];
      let j;
      if (!line.trim()) { i++; continue; }
      if (line.startsWith("```")) {
        j = i + 1;
        while (j < lines.length && !lines[j].startsWith("```")) j++;
        out.push({ type: "code", text: lines.slice(i + 1, j).join("\n") });
        i = j + 1;
      } else if (line.startsWith("## ")) {
        out.push({ type: "heading", text: line.slice(3).trim() });
        i++;
      } else if (/^- /.test(line)) {
        j = take(i, /^- /);
        out.push({ type: "list", items: lines.slice(i, j).map((l) => l.slice(2)) });
        i = j;
      } else if (/^\d+\. /.test(line)) {
        j = take(i, /^\d+\. /);
        out.push({ type: "steps", items: lines.slice(i, j).map((l) => l.replace(/^\d+\. /, "")) });
        i = j;
      } else if (/^\|.*\|\s*$/.test(line)) {
        j = take(i, /^\|.*\|\s*$/);
        const rows = lines.slice(i, j).map((l) => l.trim().slice(1, -1).split("|").map((c) => c.trim()));
        out.push({ type: "table", head: rows[0], rows: rows.slice(1) });
        i = j;
      } else {
        j = i + 1;
        while (j < lines.length && lines[j].trim() && !/^(```|## |- |\d+\. |\|.*\|\s*$)/.test(lines[j])) j++;
        out.push({ type: "text", text: lines.slice(i, j).join(" ") });
        i = j;
      }
    }
    return out;
  }

  // "a **b** `c`" -> [{text:"a "},{text:"b",mark:"bold"},{text:" "},{text:"c",mark:"code"}]
  function inline(text) {
    return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((t) => {
      if (/^\*\*[^*]+\*\*$/.test(t)) return { text: t.slice(2, -2), mark: "bold" };
      if (/^`[^`]+`$/.test(t)) return { text: t.slice(1, -1), mark: "code" };
      return { text: t };
    });
  }

  // Splits text so that https addresses can be shown as links.
  const links = (text) => text.split(/(https:\/\/[^\s<>"]*[^\s<>".,;:)])/).filter(Boolean)
    .map((t) => (/^https:\/\//.test(t) ? { text: t, url: t } : { text: t }));

  const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const words = (q) => fold(q).split(/\s+/).filter(Boolean);
  const matches = (text, q) => { const t = fold(text); return words(q).every((w) => t.includes(w)); };

  // Lessons that contain every word, with a short piece of the text around the first word found.
  function searchLessons(course, q) {
    if (!words(q).length) return [];
    return course.lessons.filter((l) => matches(`${l.title} ${l.body}`, q)).map((l) => {
      const plain = l.body.replace(/```|\*\*|`|^## |^- |\|/gm, " ").replace(/\s+/g, " ").trim();
      const at = Math.max(0, fold(plain).indexOf(words(q)[0]));
      const from = at < 50 ? 0 : plain.indexOf(" ", at - 50) + 1;
      const end = Math.min(plain.length, from + 130);
      return { lesson: l, snippet: (from ? "… " : "") + plain.slice(from, end).trim() + (end < plain.length ? " …" : "") };
    });
  }

  root.CoursePack = { FORMAT, MAX_BYTES, validate, parse, blocks, inline, links, matches, searchLessons };
})(globalThis);
