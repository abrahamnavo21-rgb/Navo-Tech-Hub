// Films film.html frame by frame.
// node render.js <folder with voice.wav and times.js> stills 3,40,70       pictures to check
// node render.js <folder> part <n> <of>                                    one slice of the film
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const fs = require("node:fs"), path = require("node:path"), { pathToFileURL } = require("node:url");
const [dir, mode, a, b] = process.argv.slice(2), FPS = 30, WIDTH = +process.env.WIDTH || 1280;

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on("pageerror", (e) => { console.error(e.message); process.exit(1); });
  await page.goto(pathToFileURL(path.join(__dirname, "film.html")).href);
  const times = JSON.parse(fs.readFileSync(path.join(dir, "times.js"), "utf8").replace(/^[^=]*=/, "").replace(/;\s*$/, ""));
  const script = JSON.parse(fs.readFileSync(path.join(__dirname, "script.json"), "utf8"));
  const length = await page.evaluate(([w, s, t]) => filmReady(w, s, t), [WIDTH, script, times]);
  const shot = async (t) => Buffer.from((await page.evaluate((t) => { filmFrame(t); return document.getElementById("film").toDataURL("image/jpeg", 0.94); }, t)).split(",")[1], "base64");
  if (mode === "stills") {
    const list = a === "likes" ? times.filter((s) => script.find((q) => q.id === s.id).like).map((s) => s.to - 1.6) : a === "parts" ? times.map((s) => s.from + 2.6) : a.split(",").map(Number);
    const start = Date.now();
    for (const [i, t] of list.entries()) fs.writeFileSync(path.join(dir, `${b || "still"}${String(i).padStart(2, "0")}.jpg`), await shot(t));
    console.log(list.length, "stills,", Math.round((Date.now() - start) / list.length), "ms each");
  } else {
    const total = Math.ceil(length * FPS), from = Math.floor(total * a / b), to = Math.floor(total * (+a + 1) / b);
    const enc = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", FPS, "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-threads", "1", path.join(dir, `part${a}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = from; f < to; f++) { if (!enc.stdin.write(await shot(f / FPS))) await new Promise((r) => enc.stdin.once("drain", r)); if ((f - from) % 300 === 0) console.log(a, f - from, "of", to - from); }
    enc.stdin.end(); await new Promise((r) => enc.on("close", r));
  }
  await browser.close();
})();
