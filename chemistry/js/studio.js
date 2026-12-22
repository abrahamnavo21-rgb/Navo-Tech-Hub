// The studio: turns a lesson from lessons.js into a film.
//
// A hidden 3D stage does the chemistry. Every time it draws a frame, the studio
// copies that frame onto a 1280x720 canvas and adds the title, the subtitle and
// the progress bar. That composed canvas is what you watch, and it is also
// exactly what gets recorded, so the video is never a surprise.
//
// Sound: a web page cannot record the browser's own speech voice directly. When
// the visitor asks for sound, the browser offers to share this tab and the
// tab's audio is recorded with the picture. Without that the film is silent,
// and the subtitles carry it.
(function (root) {
  const W = 1280, H = 720, FPS = 30;
  const MAX_SECONDS = 900;
  const L = root.Lessons, C = root.Chem, M = root.Molecules, Model = root.ChemModel;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const supported = Boolean(root.MediaRecorder && canvas.captureStream);
  const TYPES = [
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"]
  ];
  function pickType() {
    for (const [type, ext] of TYPES) if (root.MediaRecorder && MediaRecorder.isTypeSupported(type)) return { type, ext };
    return { type: "", ext: "webm" };
  }

  // What is on screen at this moment. The drawing code reads this and nothing
  // else, so a frame can be drawn at any time without asking the lesson.
  const now = {
    lesson: null, title: "", chapter: "", caption: "", said: "",
    step: 0, steps: 0, part: 0, done: true
  };

  let stage = null;            // set by attach(), below
  let listeners = [];

  // --- Drawing one frame ----------------------------------------------------

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrap(text, maxWidth) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  const FONT = 'Fredoka, "Trebuchet MS", system-ui, sans-serif';

  function drawFrame(source) {
    const bg = ctx.createRadialGradient(W * 0.4, H * 0.1, 60, W * 0.5, H * 0.5, W * 0.85);
    bg.addColorStop(0, "#1d2550");
    bg.addColorStop(1, "#0a0f1e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // The 3D picture, letterboxed so it is never stretched.
    if (source && source.width) {
      const scale = Math.min(W / source.width, H / source.height);
      const w = source.width * scale, h = source.height * scale;
      try { ctx.drawImage(source, (W - w) / 2, (H - h) / 2, w, h); } catch (e) { /* not ready yet */ }
    }

    // The badge, top left.
    const g = ctx.createLinearGradient(40, 32, 88, 80);
    g.addColorStop(0, "#5b8cff");
    g.addColorStop(1, "#22d3ee");
    ctx.fillStyle = g;
    roundRect(40, 32, 46, 46, 12);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 26px " + FONT;
    ctx.fillText("N", 63, 56);
    ctx.textAlign = "left";
    ctx.font = "600 21px " + FONT;
    ctx.fillText(now.title || "The chemistry lab", 100, 48);
    ctx.font = "15px " + FONT;
    ctx.fillStyle = "#a3aed0";
    ctx.fillText("Navo Tech Hub · the chemistry lab", 100, 70);

    // What is on the stage. It goes top right, opposite the badge, because
    // the bottom of the frame belongs to the subtitles.
    if (now.caption) {
      ctx.font = "600 20px " + FONT;
      const w = ctx.measureText(now.caption).width + 34;
      ctx.fillStyle = "rgba(34, 211, 238, .92)";
      roundRect(W - 40 - w, 34, w, 42, 21);
      ctx.fill();
      ctx.fillStyle = "#06222a";
      ctx.textAlign = "center";
      ctx.fillText(now.caption, W - 40 - w / 2, 56);
      ctx.textAlign = "left";
    }

    // The subtitle: whatever is being said right now.
    if (now.said) {
      ctx.font = "600 29px " + FONT;
      let lines = wrap(now.said, W - 300);
      if (lines.length > 3) lines = lines.slice(0, 2).concat(lines[2] + " …");
      const lh = 39;
      const bh = lines.length * lh + 26;
      const by = H - bh - 36;
      ctx.fillStyle = "rgba(8, 12, 28, .8)";
      roundRect(120, by, W - 240, bh, 18);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 15 + i * lh));
      ctx.textBaseline = "middle";
    }

    // A chapter title takes the whole screen for a moment.
    if (now.chapter) {
      ctx.fillStyle = "rgba(8, 12, 28, .72)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "600 54px " + FONT;
      const lines = wrap(now.chapter, W - 240);
      lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 - (lines.length - 1) * 33 + i * 66));
      ctx.fillStyle = "#22d3ee";
      ctx.font = "500 22px " + FONT;
      ctx.fillText("Navo Tech Hub", W / 2, H / 2 + (lines.length - 1) * 33 + 76);
    }

    // How far through we are.
    ctx.fillStyle = "rgba(255,255,255,.14)";
    ctx.fillRect(0, H - 7, W, 7);
    ctx.fillStyle = "#22d3ee";
    ctx.fillRect(0, H - 7, W * Math.max(0, Math.min(1, now.part)), 7);
  }

  // The stage calls this every time it has drawn, which is the only moment the
  // 3D picture can be copied: a web page throws the drawing away straight after.
  function onStageFrame(source) {
    drawFrame(source);
  }

  // --- Saying the words -----------------------------------------------------

  let muted = false;
  function speak(line) {
    return new Promise((resolve) => {
      const talk = root.speechSynthesis;
      if (muted || !talk || !root.SpeechSynthesisUtterance || !line) return resolve(false);
      try {
        talk.cancel();
        const say = new SpeechSynthesisUtterance(line);
        say.rate = 1;
        say.pitch = 1;
        say.onend = () => resolve(true);
        say.onerror = () => resolve(false);
        talk.speak(say);
        // Some browsers never fire onend, and a few have no voice at all, so
        // nothing is ever allowed to wait on the voice alone.
        setTimeout(() => resolve(false), 30000);
      } catch (e) { resolve(false); }
    });
  }
  function hush() {
    try { root.speechSynthesis && root.speechSynthesis.cancel(); } catch (e) { /* no voice here */ }
  }

  // --- Running a lesson -----------------------------------------------------

  let token = 0;                 // bumped to stop whatever is playing
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function apply(step) {
    if (!stage) return;
    if (step.show && step.show.element) {
      const el = C.element(step.show.element);
      stage.set(Model.atom(el.z, C));
      now.caption = el.name + " · " + el.symbol;
    }
    if (step.show && step.show.molecule) {
      const mol = M.molecule(step.show.molecule);
      if (mol) {
        stage.set(Model.molecule(mol));
        now.caption = mol.name + " · " + mol.formula;
      }
    }
    if (step.spin !== undefined) stage.spin(step.spin);
    if (step.aim) stage.aim(step.aim, Math.min(2200, L.lengthOf(step) * 0.8));
    const model = stage.model();
    if (model && model.puff && step.puff !== undefined) model.puff(step.puff);
    if (model && model.spread && step.spread !== undefined) model.spread(step.spread);
  }

  function tell(what) {
    for (const fn of listeners) { try { fn(what); } catch (e) { /* a listener's problem */ } }
  }

  async function play(lesson, options) {
    const opt = options || {};
    stop();                                  // whatever was playing, stop it
    const mine = ++token;
    const all = lesson.steps.reduce((a, s) => a + L.lengthOf(s), 0);

    now.lesson = lesson.id;
    now.title = lesson.title;
    now.steps = lesson.steps.length;
    now.step = 0;
    now.part = 0;
    now.done = false;
    now.chapter = "";
    now.said = "";
    now.caption = "";
    muted = Boolean(opt.muted);
    if (stage) stage.reset();

    let taped = null;
    if (opt.record) taped = await startTape(opt);

    let gone = 0;
    for (let i = 0; i < lesson.steps.length; i++) {
      if (token !== mine) break;
      const step = lesson.steps[i];
      const ms = L.lengthOf(step);
      now.step = i + 1;
      now.chapter = step.chapter || "";
      now.said = step.say || "";
      apply(step);
      tell({ step: i, of: lesson.steps.length, say: step.say || step.chapter || "" });

      // Say the line and show the picture for as long as the lesson asked.
      // If the voice runs long we give it a little more, but never forever.
      const spoken = speak(step.say);
      const started = performance.now();
      await Promise.all([
        (async () => {
          while (token === mine && performance.now() - started < ms) {
            now.part = Math.min(1, (gone + (performance.now() - started)) / all);
            await sleep(80);
          }
        })(),
        Promise.race([spoken, sleep(ms * 1.6)])
      ]);
      gone += ms;
      hush();
    }

    if (token === mine) {
      now.part = 1;
      now.chapter = "";
      now.said = "";
      now.done = true;
      tell({ done: true });
    }
    const film = taped ? await stopTape() : null;
    if (token === mine && opt.onEnd) opt.onEnd(film);
    return film;
  }

  function stop() {
    token++;
    hush();
    now.done = true;
    now.said = "";
    now.chapter = "";
    if (taping) stopTape();
  }

  // --- Recording ------------------------------------------------------------

  let taping = null, chunks = [], format = null, sound = null;

  async function tabSound() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return null;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "include"
      });
      stream.getVideoTracks().forEach((t) => t.stop());     // only the sound is wanted
      return stream.getAudioTracks().length ? stream : null;
    } catch (e) {
      return null;                                          // they said no: record it silent
    }
  }

  async function startTape(opt) {
    if (!supported || taping) return null;
    sound = opt.sound ? await tabSound() : null;
    const stream = canvas.captureStream(FPS);
    if (sound) sound.getAudioTracks().forEach((t) => stream.addTrack(t));
    format = pickType();
    chunks = [];
    try {
      taping = new MediaRecorder(stream, format.type
        ? { mimeType: format.type, videoBitsPerSecond: 4000000 } : {});
    } catch (e) {
      taping = new MediaRecorder(stream);
      format = { type: taping.mimeType, ext: /mp4/.test(taping.mimeType) ? "mp4" : "webm" };
    }
    taping.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    taping.start(1000);
    setTimeout(() => { if (taping) stop(); }, MAX_SECONDS * 1000);
    return true;
  }

  function stopTape() {
    if (!taping) return Promise.resolve(null);
    const rec = taping;
    taping = null;
    return new Promise((resolve) => {
      rec.onstop = () => {
        if (sound) sound.getTracks().forEach((t) => t.stop());
        sound = null;
        const blob = new Blob(chunks, { type: (format.type || rec.mimeType || "video/webm").split(";")[0] });
        chunks = [];
        const name = `chemistry-${now.lesson || "lesson"}.${format.ext}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        resolve({ blob, url, name, size: blob.size });
      };
      try { rec.stop(); } catch (e) { resolve(null); }
    });
  }

  const API = {
    canvas, supported,
    // The hidden 3D stage the films are shot on.
    attach(made) { stage = made; return made; },
    onStageFrame,
    play, stop,
    watch(fn) { listeners.push(fn); },
    get playing() { return !now.done; },
    get recording() { return Boolean(taping); },
    canAskForSound: Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia),
    state: now,
    drawFrame
  };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.Studio = API;
})(typeof window === "object" ? window : globalThis);
