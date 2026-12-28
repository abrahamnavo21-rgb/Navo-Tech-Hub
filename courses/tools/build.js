// Turns the text files in courses/source/ into course files and the catalogue.
// Run with:  npm run courses
const fs = require("node:fs");
const path = require("node:path");
require("../js/pack.js");

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

function readSource(id, text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const fail = (n, why) => { throw new Error(`${id}.md, line ${n + 1}: ${why}`); };
  const course = { format: "navo-course", formatVersion: 1, id, lessons: [] };
  let i = 0;
  for (; i < lines.length && lines[i].trim() !== "---"; i++) {
    if (!lines[i].trim()) continue;
    const m = /^(\w+):\s*(.+)$/.exec(lines[i]) || fail(i, "expected a line like \"title: My course\"");
    course[m[1]] = m[1] === "version" ? Number(m[2]) : m[2].trim();
  }
  if (i === lines.length) fail(0, "no --- line after the course details");
  let lesson, question, inCode = false;
  for (i++; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) {
      inCode = !inCode;
      if (question) {
        if (question.options.length) fail(i, "a code example must come before the answers");
        continue;
      }
    }
    else if (!inCode && line.startsWith("# ")) {
      lesson = { id: slug(line.slice(2)), title: line.slice(2).trim(), body: "", quiz: [] };
      course.lessons.push(lesson);
      question = null;
      continue;
    } else if (!inCode && lesson && line.startsWith("? ")) {
      question = { question: line.slice(2).trim(), options: [], answer: -1, why: "" };
      lesson.quiz.push(question);
      continue;
    }
    if (question && inCode) { question.code = question.code === undefined ? line : `${question.code}\n${line}`; continue; }
    if (!line.trim() && (!lesson || question)) continue;
    if (!lesson) fail(i, "text before the first \"# Lesson title\"");
    if (!question) { lesson.body += line + "\n"; continue; }
    const rest = line.slice(2).trim();
    if (line.startsWith("* ") && question.answer === -1) { question.answer = question.options.length; question.options.push(rest); }
    else if (line.startsWith("* ")) fail(i, "a question can have only one correct answer");
    else if (line.startsWith("- ")) question.options.push(rest);
    else if (line.startsWith("> ")) question.why = rest;
    else fail(i, "after a question, lines must start with \"* \", \"- \" or \"> \"");
  }
  if (inCode) fail(lines.length - 1, "a ``` code example is never closed");
  course.lessons.forEach((l) => { l.body = l.body.trim(); });
  try { return globalThis.CoursePack.validate(course); } catch (e) { throw new Error(`${id}.md: ${e.message}`); }
}

// Returns { "packs/x.json": text, "catalogue.json": text }
function build(dir) {
  const files = {};
  const courses = fs.readdirSync(path.join(dir, "source")).filter((f) => f.endsWith(".md")).sort().map((f) => {
    const course = readSource(f.slice(0, -3), fs.readFileSync(path.join(dir, "source", f), "utf8"));
    const text = JSON.stringify(course);
    const file = `packs/${course.id}.json`;
    files[file] = text;
    const { id, version, title, subject, level, summary, author, source, licence } = course;
    return { id, version, title, subject, level, summary, author, source, licence, file, bytes: Buffer.byteLength(text), lessons: course.lessons.map((l) => l.title) };
  });
  files["catalogue.json"] = JSON.stringify({ courses }, null, 2) + "\n";
  return files;
}

module.exports = { readSource, build };

if (require.main === module) {
  const dir = path.join(__dirname, "..");
  try {
    const files = build(dir);
    for (const [name, text] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), text);
      console.log(`${name}  ${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`);
    }
    fs.readdirSync(path.join(dir, "packs")).filter((f) => !files[`packs/${f}`])
      .forEach((f) => console.log(`Note: packs/${f} has no source file and is not in the catalogue.`));
  } catch (e) { console.error(e.message); process.exit(1); }
}
