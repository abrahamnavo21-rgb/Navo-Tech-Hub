// Camera and photo scanning. Pictures stay in memory and are thrown away after reading.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const video = $("video");
  let stream = null;
  let engine = null;   // the text reader, loaded on first use
  let session = 0;     // goes up to cancel a scan that is under way
  let number = "";     // the full number; the box shows it masked unless asked
  let shown = false;

  const say = (text) => { $("status").textContent = text; };

  function reader() {
    if (!engine) {
      const here = (path) => new URL(path, document.baseURI).href;
      engine = Tesseract.createWorker("eng", 1, {
        workerPath: here("vendor/worker.min.js"),
        corePath: here("vendor/tesseract-core-simd-lstm.wasm.js"),
        langPath: here("vendor"),
        workerBlobURL: false,
        cacheMethod: "none",
      }).then(async (worker) => {
        await worker.setParameters({ tessedit_char_whitelist: "0123456789/ ", tessedit_pageseg_mode: "11" });
        return worker;
      });
      engine.catch(() => { engine = null; });
    }
    return engine;
  }

  // Greys and sharpens the contrast of part of a picture. Light lettering on a
  // dark card reads better turned into dark on light.
  function prepare(source, x, y, w, h, invert) {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = Math.round(1200 * h / w);
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);
    const image = g.getImageData(0, 0, canvas.width, canvas.height);
    const p = image.data;
    let low = 255, high = 0;
    for (let i = 0; i < p.length; i += 4) {
      const grey = p[i] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      if (grey < low) low = grey;
      if (grey > high) high = grey;
    }
    const scale = 255 / Math.max(1, high - low);
    for (let i = 0; i < p.length; i += 4) {
      const v = (p[i] - low) * scale;
      p[i] = p[i + 1] = p[i + 2] = invert ? 255 - v : v;
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }

  async function read(canvas) {
    const { data } = await (await reader()).recognize(canvas);
    return { number: Card.findNumber(data.text), expiry: Card.findExpiry(data.text) };
  }

  // The part of the camera picture inside the guide frame.
  function guideArea() {
    const view = video.getBoundingClientRect(), box = $("guide").getBoundingClientRect();
    const scale = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
    const left = (view.width - video.videoWidth * scale) / 2, top = (view.height - video.videoHeight * scale) / 2;
    return [(box.left - view.left - left) / scale, (box.top - view.top - top) / scale, box.width / scale, box.height / scale];
  }

  function stopCamera() {
    session++;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = $("guide").hidden = $("stop").hidden = true;
    $("placeholder").hidden = $("start").hidden = false;
  }

  async function startCamera() {
    stopCamera();
    const mine = session;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return say("This browser can't use the camera here. Use a photo or type the number.");
    }
    $("start").hidden = true;
    say("Starting the camera…");
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } });
      if (mine !== session) return opened.getTracks().forEach((t) => t.stop());
      stream = opened;
      video.srcObject = stream;
      video.hidden = $("guide").hidden = $("stop").hidden = false;
      $("placeholder").hidden = true;
      await video.play();
    } catch (e) {
      if (mine !== session) return;
      stopCamera();
      return say("Couldn't open the camera. Allow camera access, or use a photo.");
    }
    scan(mine);
  }

  // Reads frame after frame until the same number is seen twice.
  async function scan(mine) {
    const seen = {};
    let expiry = "";
    say("Fit the card inside the frame…");
    try {
      for (let frame = 0; mine === session; frame++) {
        const found = await read(prepare(video, ...guideArea(), frame % 2 === 1));
        if (mine !== session) return;
        expiry = found.expiry || expiry;
        if (found.number && (seen[found.number] = (seen[found.number] || 0) + 1) === 2) {
          stopCamera();
          return fill(found.number, expiry);
        }
        if (frame === 15) say("Still looking. Tilt the card to avoid glare, or type the number below.");
        await new Promise((done) => setTimeout(done, 150));
      }
    } catch (e) {
      if (mine !== session) return;
      stopCamera();
      say("The scanner couldn't start on this device. Type the number below.");
    }
  }

  async function scanPhoto(file) {
    stopCamera();
    const mine = session;
    say("Reading the photo…");
    try {
      const picture = await createImageBitmap(file);
      let found = { number: "", expiry: "" }, expiry = "";
      for (const invert of [false, true]) {
        found = await read(prepare(picture, 0, 0, picture.width, picture.height, invert));
        expiry = expiry || found.expiry;
        if (found.number || mine !== session) break;
      }
      picture.close();
      if (mine !== session) return;
      if (found.number) return fill(found.number, expiry);
      say("No card number found. Try a closer, sharper photo, or type it below.");
    } catch (e) {
      if (mine === session) say("Couldn't read that file. Choose a photo of your card.");
    }
  }

  function fill(found, expiry) {
    number = found;
    shown = false;
    $("expiry").value = expiry;
    render();
    say("Card read. Check the details against your card.");
  }

  function render() {
    $("number").value = shown ? Card.format(number) : number && Card.mask(number);
    $("number").readOnly = !shown && number !== "";
    $("show").textContent = shown ? "Hide number" : "Show number";
    $("show").setAttribute("aria-pressed", String(shown));
    check();
  }

  function check() {
    const expiry = $("expiry").value;
    $("brand").textContent = Card.brand(number) && "· " + Card.brand(number);
    const notes = [];
    if (number) notes.push(Card.valid(number) ? "Number looks right." : "That number isn't complete or has a wrong digit.");
    if (Card.expired(expiry)) notes.push("This card has expired.");
    $("check").textContent = notes.join(" ");
  }

  $("start").addEventListener("click", startCamera);
  $("stop").addEventListener("click", () => { stopCamera(); say("Camera stopped."); });
  $("photo").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) scanPhoto(file);
  });
  $("number").addEventListener("input", (e) => {
    number = e.target.value.replace(/\D/g, "").slice(0, 19);
    shown = true;
    e.target.value = Card.format(number);
    $("show").textContent = "Hide number";
    $("show").setAttribute("aria-pressed", "true");
    check();
  });
  $("expiry").addEventListener("input", (e) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
    e.target.value = digits.length > 2 ? digits.slice(0, 2) + "/" + digits.slice(2) : digits;
    check();
  });
  $("show").addEventListener("click", () => { shown = !shown; render(); });
  $("copy").addEventListener("click", async () => {
    if (!number) return say("There's no number to copy yet.");
    try { await navigator.clipboard.writeText(number); say("Number copied."); }
    catch (e) { say("Couldn't copy. Press Show number and copy it yourself."); }
  });
  $("clear").addEventListener("click", () => {
    stopCamera();
    number = "";
    shown = false;
    $("expiry").value = "";
    render();
    say("Cleared.");
  });
  // Turn the camera off when the visitor leaves the page or switches away.
  document.addEventListener("visibilitychange", () => { if (document.hidden && stream) { stopCamera(); say("Camera stopped."); } });
  window.addEventListener("pagehide", stopCamera);
})();
