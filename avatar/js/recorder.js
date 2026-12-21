// =========================================================================
// Navo — record a video you can download
// =========================================================================
// Press "Record video", let Navo talk or read, then press "Stop & download".
// Each frame copies the live SVG scene onto a 1280x720 canvas and adds
// subtitles (whatever Navo is saying), the floating reactions and the
// Navo Tech Hub badge. The browser's MediaRecorder turns that into a video:
// MP4 where the browser supports it, otherwise WebM.
//
// Sound: web pages can't record the browser's own speech voice directly.
// When "Include sound" is ticked, the browser asks to share this tab, and the
// tab's audio (Navo's voice) is recorded. On phones, or if you skip that,
// the video is silent but still has subtitles.
//
// Public API (window.Recorder):
//   start({ sound }) -> Promise<boolean>   starts recording
//   stop()           -> Promise<{ blob, url, name } | null>   stops and downloads
//   recording        true while recording
//   supported        false in browsers that can't record video

(function () {
  const W = 1280, H = 720, FPS = 30;
  const MAX_SECONDS = 600; // 10 minutes
  const svg = window.Scene.svg;
  const bubble = document.getElementById("speech");
  const reactions = document.getElementById("reactions");
  const tourCard = document.getElementById("tour-card");

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const supported = Boolean(window.MediaRecorder && canvas.captureStream);
  const TYPES = [
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"],
  ];
  function pickType() {
    for (const [type, ext] of TYPES) if (MediaRecorder.isTypeSupported(type)) return { type, ext };
    return { type: "", ext: "webm" };
  }

  // Where the scene sits inside the video frame.
  const vb = svg.viewBox.baseVal;
  const sceneH = 660;
  const sceneW = (sceneH * vb.width) / vb.height;
  const sceneX = (W - sceneW) / 2;
  const sceneY = H - sceneH - 10;

  // ---- Drawing one frame -----------------------------------------------------
  let latest = null;     // the most recent decoded picture of the scene
  let decoding = false;

  function snapshotScene() {
    if (decoding) return;
    decoding = true;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", Math.round(sceneW * 2));
    clone.setAttribute("height", Math.round(sceneH * 2));
    clone.removeAttribute("style");
    const text = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => { latest = img; decoding = false; URL.revokeObjectURL(url); };
    img.onerror = () => { decoding = false; URL.revokeObjectURL(url); };
    img.src = url;
  }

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
    const words = text.split(/\s+/);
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

  function drawFrame() {
    // background
    const bg = ctx.createRadialGradient(W * 0.35, 0, 50, W * 0.5, H * 0.4, W * 0.8);
    bg.addColorStop(0, "#1d2550");
    bg.addColorStop(1, "#0b1020");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // the scene
    if (latest) ctx.drawImage(latest, sceneX, sceneY, sceneW, sceneH);

    // floating reactions (emoji)
    const sr = svg.getBoundingClientRect();
    if (sr.width) {
      for (const el of reactions.children) {
        const r = el.getBoundingClientRect();
        const op = +getComputedStyle(el).opacity;
        if (!op) continue;
        const x = sceneX + ((r.left + r.width / 2 - sr.left) / sr.width) * sceneW;
        const y = sceneY + ((r.top + r.height / 2 - sr.top) / sr.height) * sceneH;
        ctx.globalAlpha = op;
        ctx.font = `${Math.round((r.height / sr.height) * sceneH)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(el.textContent, x, y);
        ctx.globalAlpha = 1;
      }
    }

    // badge
    const g = ctx.createLinearGradient(28, 24, 76, 72);
    g.addColorStop(0, "#5b8cff");
    g.addColorStop(1, "#22d3ee");
    ctx.fillStyle = g;
    roundRect(28, 24, 48, 48, 12);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "800 28px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", 52, 50);
    ctx.textAlign = "left";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText("Navo Tech Hub", 90, 42);
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillStyle = "#a3aed0";
    ctx.fillText("Navo · isometric AI", 90, 64);

    // tour: chapter title (top right) and the example question (top centre)
    if (tourCard && !tourCard.hidden) {
      const chapter = tourCard.querySelector(".tour-chapter").textContent;
      if (chapter) {
        ctx.font = "700 22px system-ui, sans-serif";
        const w = ctx.measureText(chapter).width + 36;
        ctx.fillStyle = "rgba(91, 140, 255, 0.92)";
        roundRect(W - 28 - w, 28, w, 44, 22);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(chapter, W - 28 - w / 2, 51);
      }
      const asked = tourCard.querySelector(".tour-asked");
      if (!asked.hidden && asked.textContent) {
        ctx.font = "600 26px system-ui, sans-serif";
        const w = Math.min(W - 400, ctx.measureText(asked.textContent).width + 44);
        ctx.fillStyle = "#22d3ee";
        roundRect((W - w) / 2, 96, w, 50, 16);
        ctx.fill();
        ctx.fillStyle = "#06222a";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(asked.textContent, W / 2, 121, w - 30);
      }
    }

    // subtitles: whatever Navo is saying right now
    const said = !bubble.hidden && bubble.textContent.trim();
    if (said && said !== "…") {
      ctx.font = "600 30px system-ui, sans-serif";
      let lines = wrap(said, W - 260);
      if (lines.length > 4) lines = lines.slice(0, 3).concat(lines[3] + " …");
      const lh = 40;
      const bh = lines.length * lh + 28;
      const by = H - bh - 30;
      ctx.fillStyle = "rgba(8, 12, 28, 0.78)";
      roundRect(100, by, W - 200, bh, 18);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 16 + i * lh));
    }
  }

  // ---- Recording ---------------------------------------------------------------
  let recorder = null;
  let chunks = [];
  let audioStream = null;
  let loop = null;
  let startedAt = 0;
  let format = null;
  let onTick = null;

  async function getTabAudio() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return null;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "include",
      });
      stream.getVideoTracks().forEach((t) => t.stop()); // we only need the sound
      if (!stream.getAudioTracks().length) return null;
      return stream;
    } catch {
      return null; // the visitor said no: record without sound
    }
  }

  async function start({ sound = true } = {}) {
    if (!supported || recorder) return false;
    audioStream = sound ? await getTabAudio() : null;

    snapshotScene();
    drawFrame();
    const stream = canvas.captureStream(FPS);
    if (audioStream) audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));

    format = pickType();
    chunks = [];
    try {
      recorder = new MediaRecorder(stream, format.type ? { mimeType: format.type, videoBitsPerSecond: 4_000_000 } : {});
    } catch {
      recorder = new MediaRecorder(stream);
      format = { type: recorder.mimeType, ext: /mp4/.test(recorder.mimeType) ? "mp4" : "webm" };
    }
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.start(1000);
    startedAt = performance.now();

    loop = setInterval(() => {
      snapshotScene();
      drawFrame();
      const secs = (performance.now() - startedAt) / 1000;
      if (onTick) onTick(secs);
      if (secs >= MAX_SECONDS) stop();
    }, 1000 / FPS);
    return { withSound: Boolean(audioStream) };
  }

  function stop() {
    if (!recorder) return Promise.resolve(null);
    const rec = recorder;
    recorder = null;
    clearInterval(loop);
    return new Promise((resolve) => {
      rec.onstop = () => {
        if (audioStream) audioStream.getTracks().forEach((t) => t.stop());
        audioStream = null;
        const blob = new Blob(chunks, { type: (format.type || rec.mimeType || "video/webm").split(";")[0] });
        chunks = [];
        const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
        const name = `navo-${stamp}.${format.ext}`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        resolve({ blob, url, name });
      };
      rec.stop();
    });
  }

  window.Recorder = {
    start,
    stop,
    supported,
    get recording() { return Boolean(recorder); },
    set onTick(fn) { onTick = fn; },
    canAskForSound: Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia),
  };
})();
