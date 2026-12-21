// =========================================================================
// Navo — the isometric character (pure SVG, no libraries)
// =========================================================================
// Navo is an original character made for Navo Tech Hub: a hovering reader-bot
// with a visor face, headphones, a cyan scarf, the "N" logo on its chest and
// three data cubes orbiting its head.
//
// Everything is built from 3D boxes projected with an isometric projection:
// x runs down-right, y runs down-left, z runs up. The face is drawn flat and
// mapped onto the front of the head, so expressions are easy to change.
//
// All movement is calculated here in JavaScript, frame by frame, and written
// straight into the SVG. That way a copy of the SVG at any moment shows
// exactly what is on screen, which is what the video recorder needs.
//
// Public API (window.Scene):
//   setMood(mood)        neutral | happy | thinking | surprised | sad | listening
//   setSpeaking(bool)    moves the mouth while talking
//   setReading(bool)     holds an open book
//   wave()               waves the arm once
//   mouthPulse()         opens the mouth for one syllable (call on each word)
//   lookAt(clientX, clientY)  eyes follow the pointer
//   svg                  the <svg> element (for the video recorder)

(function () {
  const NS = "http://www.w3.org/2000/svg";
  const C = Math.cos(Math.PI / 6); // 0.866
  const S = 0.5;
  const svg = document.getElementById("scene");
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- Helpers ------------------------------------------------------------
  function h(tag, attrs, parent) {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  }
  // 3D point -> screen point
  function P(x, y, z) { return [(x - y) * C, (x + y) * S - z]; }
  function pts(list) { return list.map((p) => P(...p).map((n) => n.toFixed(1)).join(",")).join(" "); }

  // An isometric box. colors = [top, left (front), right (side)]
  function box(parent, x, y, z, w, d, hgt, colors, cls) {
    const g = h("g", cls ? { class: cls } : {}, parent);
    const [top, left, right] = colors;
    h("polygon", { points: pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + hgt], [x, y + d, z + hgt]]), fill: left }, g);
    h("polygon", { points: pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + hgt], [x + w, y, z + hgt]]), fill: right }, g);
    h("polygon", { points: pts([[x, y, z + hgt], [x + w, y, z + hgt], [x + w, y + d, z + hgt], [x, y + d, z + hgt]]), fill: top }, g);
    return g;
  }
  // A group whose flat drawing lands on the front plane y = yf, starting at
  // x = x0, z = zTop (u runs along +x, v runs down).
  function facePlane(parent, x0, yf, zTop) {
    const [e, f] = P(x0, yf, zTop);
    return h("g", { transform: `matrix(${C},${S},0,1,${e.toFixed(2)},${f.toFixed(2)})` }, parent);
  }
  // The side plane x = xf, starting at the near edge y = yMax (reads left to right).
  function sidePlane(parent, xf, yMax, zTop) {
    const [e, f] = P(xf, yMax, zTop);
    return h("g", { transform: `matrix(${C},${-S},0,1,${e.toFixed(2)},${f.toFixed(2)})` }, parent);
  }
  function shade(hex, pct) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + (c * pct) / 100)));
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  const tri = (hex) => [shade(hex, 18), hex, shade(hex, -22)];

  // ---- Palette (Navo Tech Hub brand) ---------------------------------------
  const BLUE = "#5b8cff";
  const CYAN = "#22d3ee";
  const SHELL = ["#f6f8fe", "#dbe3f3", "#b8c4de"];
  const DARK = ["#4a5577", "#343d5c", "#262d47"];
  const FLOOR = ["#2b3352", "#1f2640", "#171c31"];
  const WOOD = ["#c89463", "#a8723f", "#87592e"];
  const MOOD_COLOR = { neutral: CYAN, happy: "#6ee7b7", thinking: "#ffd166", surprised: "#f472b6", sad: "#7fa6ff", listening: "#ff7a7a" };

  // ---- Styles live inside the SVG so a saved copy looks the same -------------
  h("style", {}, svg).textContent = `
    .grid polyline { stroke: #36406a; stroke-width: .8; fill: none; }
    .edge { stroke: ${BLUE}; stroke-width: 2; fill: none; opacity: .7; }
    .eyes { fill: #8ff8ff; }
    .eyes .line { fill: none; stroke: #8ff8ff; stroke-width: 3; stroke-linecap: round; }
    .eyes .hole { fill: #10162e; }
    .brows path { fill: none; stroke: #8ff8ff; stroke-width: 2; stroke-linecap: round; opacity: .85; }
    .mouth { fill: none; stroke: #8ff8ff; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
    .mouth.open { fill: #ff8fb1; }
    .cheeks ellipse { fill: #ff8fb1; opacity: 0; }
    [data-mood="happy"] .cheeks ellipse { opacity: .75; }
    [data-mood="sad"] .eyes, [data-mood="sad"] .eyes .line { fill: #a8c8ff; stroke: #a8c8ff; }
    [data-mood="sad"] .brows path, [data-mood="sad"] .mouth { stroke: #a8c8ff; }
    .waves path { fill: none; stroke: #ff7a7a; stroke-width: 2; stroke-linecap: round; }
    .logo-text { font: 800 15px Arial, sans-serif; fill: #fff; }
    .side-text { font: 700 8px Arial, sans-serif; fill: #6b7799; letter-spacing: 1px; }
  `;

  // ---- Defs -------------------------------------------------------------------
  const defs = h("defs", {}, svg);
  const glow = h("filter", { id: "glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
  h("feGaussianBlur", { stdDeviation: "3", result: "b" }, glow);
  const merge = h("feMerge", {}, glow);
  h("feMergeNode", { in: "b" }, merge);
  h("feMergeNode", { in: "SourceGraphic" }, merge);
  const soft = h("filter", { id: "soft", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
  h("feGaussianBlur", { stdDeviation: "6" }, soft);
  const grad = h("linearGradient", { id: "brand", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
  h("stop", { offset: 0, "stop-color": BLUE }, grad);
  h("stop", { offset: 1, "stop-color": CYAN }, grad);

  // ---- Platform -----------------------------------------------------------------
  const world = h("g", { class: "world" }, svg);
  box(world, -130, -130, -16, 260, 260, 16, FLOOR);
  const grid = h("g", { class: "grid" }, world);
  for (let i = -130; i <= 130; i += 26) {
    h("polyline", { points: pts([[i, -130, 0], [i, 130, 0]]) }, grid);
    h("polyline", { points: pts([[-130, i, 0], [130, i, 0]]) }, grid);
  }
  h("polyline", { class: "edge", points: pts([[-130, 130, 0], [130, 130, 0], [130, -130, 0]]) }, world);

  // ---- Bookshelf (left side, facing you) ----------------------------------------
  const shelf = h("g", { class: "shelf" }, world);
  const BOOKS = ["#ff7a7a", "#ffd166", "#6ee7b7", BLUE, "#c084fc", "#f472b6", CYAN];
  const SX = -98; // the open front of the shelf is the plane x = SX
  box(shelf, -124, -74, 0, 26, 100, 132, WOOD);
  [8, 50, 92].forEach((zs, row) => {
    h("polygon", { points: pts([[SX, -68, zs], [SX, 20, zs], [SX, 20, zs + 36], [SX, -68, zs + 36]]), fill: "#5a3a1c" }, shelf);
    let y = -66;
    let i = row * 3;
    while (y < 16) {
      const w = 6 + ((i * 7) % 5);
      const tall = 22 + ((i * 11) % 11);
      const col = BOOKS[i % BOOKS.length];
      const flat = i % 9 === 4; // a book lying down now and then
      box(shelf, SX - 16, y, zs, 15, Math.min(flat ? 16 : w, 18 - y), flat ? 7 : tall, [col, shade(col, -16), shade(col, -30)]);
      y += (flat ? 16 : w) + 1;
      i++;
    }
  });

  // ---- Desk with lamp (back right) ------------------------------------------------
  const desk = h("g", { class: "desk" }, world);
  [[50, -120], [106, -120], [50, -84], [106, -84]].forEach(([x, y]) => box(desk, x, y, 0, 8, 8, 52, WOOD));
  box(desk, 44, -124, 52, 76, 52, 6, WOOD);
  box(desk, 60, -112, 58, 30, 22, 6, ["#ffd166", "#e8b341", "#c99a2c"]);
  box(desk, 62, -110, 64, 26, 20, 6, ["#6ee7b7", "#4fc99a", "#36a67c"]);
  box(desk, 59, -113, 70, 30, 22, 5, ["#ff7a7a", "#e35b5b", "#c24646"]);
  box(desk, 100, -116, 58, 12, 12, 3, DARK);
  const [l1x, l1y] = P(106, -110, 61), [l2x, l2y] = P(106, -110, 96);
  h("line", { x1: l1x, y1: l1y, x2: l2x, y2: l2y, stroke: "#3e4866", "stroke-width": 3 }, desk);
  const lamp = h("circle", { cx: P(106, -110, 98)[0], cy: P(106, -110, 98)[1], r: 9, fill: "#ffe8a3", filter: "url(#glow)" }, desk);

  // ---- Navo -------------------------------------------------------------------------
  const shadow = h("ellipse", { cx: 0, cy: 4, rx: 44, ry: 20, fill: "#000", opacity: 0.3 }, world);
  const hoverGlow = h("ellipse", { cx: P(0, 0, 4)[0], cy: P(0, 0, 4)[1], rx: 34, ry: 17, fill: CYAN, opacity: 0.35, filter: "url(#soft)" }, world);
  const bot = h("g", { class: "navo" }, world);

  // hover thruster
  box(bot, -13, -11, 22, 26, 22, 12, DARK);
  const jet = h("ellipse", { cx: P(0, 0, 22)[0], cy: P(0, 0, 22)[1] + 2, rx: 14, ry: 7, fill: CYAN, filter: "url(#glow)" }, bot);

  // back arm (behind the body)
  const backArm = h("g", {}, bot);
  box(backArm, -35, -6, 48, 10, 12, 34, SHELL);
  box(backArm, -37, -8, 38, 14, 16, 12, tri(BLUE));
  const backPivot = P(-30, 0, 80);

  // body
  box(bot, -24, -18, 34, 48, 36, 54, SHELL);
  box(bot, -24.5, -18.5, 40, 49, 37, 3, tri(BLUE)); // belt line
  // chest logo (like the site's favicon)
  const chest = facePlane(bot, -24, 18, 84);
  const ring = h("rect", { x: 11, y: 5, width: 26, height: 26, rx: 7, fill: CYAN, filter: "url(#glow)", opacity: 0.6 }, chest);
  h("rect", { x: 12, y: 6, width: 24, height: 24, rx: 6, fill: "url(#brand)" }, chest);
  h("text", { class: "logo-text", x: 24, y: 24, "text-anchor": "middle" }, chest).textContent = "N";
  // name on the side
  const side = sidePlane(bot, 24, 18, 84);
  h("text", { class: "side-text", x: 18, y: 22, "text-anchor": "middle" }, side).textContent = "NAVO";

  // scarf (it doubles as the neck) and its tail
  box(bot, -16, -16, 86, 32, 32, 10, tri(CYAN));
  box(bot, 6, 16, 64, 8, 4, 26, tri(shade(CYAN, -12)));
  box(bot, 6, 16, 60, 8, 4, 4, tri(shade(CYAN, -25)));

  // head
  const head = h("g", {}, bot);
  box(head, -42, -12, 106, 10, 24, 26, DARK); // back ear cup
  box(head, -40, -4, 130, 4, 8, 20, DARK);    // back band
  box(head, -32, -24, 96, 64, 48, 48, SHELL);
  box(head, -40, -4, 144, 80, 8, 6, DARK);    // band over the top
  // face (drawn flat, mapped onto the front of the head, 64 x 48 units)
  const faceRoot = facePlane(head, -32, 24, 144);
  h("rect", { x: 4, y: 4, width: 56, height: 40, rx: 10, fill: "#10162e" }, faceRoot);
  h("rect", { x: 4, y: 4, width: 56, height: 40, rx: 10, fill: "none", stroke: CYAN, "stroke-width": 1, opacity: 0.4 }, faceRoot);
  const face = h("g", { transform: "translate(2 -1)" }, faceRoot);
  const brows = h("g", { class: "brows" }, face);
  const browL = h("path", {}, brows);
  const browR = h("path", {}, brows);
  const eyes = h("g", { class: "eyes", filter: "url(#glow)" }, face);
  const eyeL = h("g", {}, eyes);
  const eyeR = h("g", {}, eyes);
  const cheeks = h("g", { class: "cheeks" }, face);
  h("ellipse", { cx: 10, cy: 33, rx: 4, ry: 2.5 }, cheeks);
  h("ellipse", { cx: 50, cy: 33, rx: 4, ry: 2.5 }, cheeks);
  const mouth = h("path", { class: "mouth", filter: "url(#glow)" }, face);
  box(head, 36, -4, 130, 4, 8, 20, DARK);     // front band
  box(head, 32, -12, 106, 10, 24, 26, DARK);  // front ear cup
  box(head, 42, -8, 110, 2, 16, 18, tri(CYAN)); // ear light
  const headPivot = P(0, 0, 96);

  // front arm (in front of the body)
  const frontArm = h("g", {}, bot);
  box(frontArm, 25, -6, 48, 10, 12, 34, SHELL);
  box(frontArm, 23, -8, 38, 14, 16, 12, tri(BLUE));
  const frontPivot = P(30, 0, 80);

  // the book Navo reads from
  const book = h("g", { opacity: 0 }, bot);
  h("polygon", { points: pts([[-26, 32, 54], [0, 40, 50], [0, 40, 80], [-26, 32, 84]]), fill: BLUE }, book);
  h("polygon", { points: pts([[0, 40, 50], [26, 32, 54], [26, 32, 84], [0, 40, 80]]), fill: shade(BLUE, -22) }, book);
  h("polygon", { points: pts([[-24, 30, 84], [0, 37, 80], [24, 30, 84], [0, 33, 88]]), fill: "#fdf6e3" }, book);
  const [s1x, s1y] = P(0, 40, 50), [s2x, s2y] = P(0, 40, 80);
  h("line", { x1: s1x, y1: s1y, x2: s2x, y2: s2y, stroke: "#ffd166", "stroke-width": 2 }, book);
  const cover = facePlane(book, -22, 33, 78);
  h("text", { x: 10, y: 14, "font-size": 11, "text-anchor": "middle" }, cover).textContent = "📖";

  // listening waves
  const waves = h("g", { class: "waves" }, bot);
  const waveArcs = [1, 2, 3].map((i) => {
    const [wx, wy] = P(-46, 0, 120);
    return h("path", { d: `M ${wx - i * 8} ${wy - i * 7} q ${-i * 5} ${i * 7} 0 ${i * 14}`, opacity: 0 }, waves);
  });

  // orbiting data cubes
  const bits = [0, 1, 2].map(() => h("g", {}, bot));
  bits.forEach((g) => box(g, -4, -4, -4, 8, 8, 8, tri(CYAN)));

  // ---- Expressions ------------------------------------------------------------------
  // Eye shapes are drawn around (0,0) and placed at (18,22) and (42,22).
  const EYES = {
    neutral:   () => `<rect x="-5" y="-6" width="10" height="12" rx="4"/>`,
    listening: () => `<rect x="-5" y="-7" width="10" height="14" rx="4"/>`,
    happy:     () => `<path d="M -6 2 Q 0 -8 6 2" class="line"/>`,
    surprised: () => `<circle r="7"/><circle r="3" class="hole"/>`,
    sad:       () => `<rect x="-5" y="-3" width="10" height="8" rx="4"/>`,
    thinking:  (side) => side === "L" ? `<rect x="-5" y="-4" width="10" height="7" rx="3"/>` : `<rect x="-5" y="-7" width="10" height="12" rx="4"/>`,
  };
  const BROWS = {
    neutral:   ["", ""],
    listening: ["M 12 11 L 24 10", "M 36 10 L 48 11"],
    happy:     ["", ""],
    surprised: ["M 11 9 Q 18 4 25 9", "M 35 9 Q 42 4 49 9"],
    sad:       ["M 12 12 L 24 9", "M 36 9 L 48 12"],
    thinking:  ["M 12 13 L 24 13", "M 36 9 Q 42 5 48 8"],
  };
  const MOUTHS = {
    neutral:   "M 24 35 Q 30 38 36 35",
    listening: "M 26 36 L 34 36",
    happy:     "M 20 33 Q 30 42 40 33",
    surprised: "M 27 36 a 3 4 0 1 0 6 0 a 3 4 0 1 0 -6 0",
    sad:       "M 22 38 Q 30 32 38 38",
    thinking:  "M 25 36 Q 31 34 36 37",
  };
  const OPEN = ["M 23 34 Q 30 44 37 34 Z", "M 25 34 Q 30 40 35 34 Z", "M 22 34 Q 30 46 38 34 Z"];

  let mood = "neutral";
  let speaking = false;
  let reading = false;
  let look = [0, 0];

  function drawEyes() {
    const make = EYES[mood] || EYES.neutral;
    eyeL.innerHTML = make("L");
    eyeR.innerHTML = make("R");
    const [dx, dy] = mood === "thinking" ? [3, -3] : look;
    eyeL.setAttribute("transform", `translate(${18 + dx} ${22 + dy})`);
    eyeR.setAttribute("transform", `translate(${42 + dx} ${22 + dy})`);
  }

  function setMood(m) {
    mood = EYES[m] ? m : "neutral";
    svg.dataset.mood = mood;
    drawEyes();
    const [l, r] = BROWS[mood];
    browL.setAttribute("d", l);
    browR.setAttribute("d", r);
    if (!speaking) mouth.setAttribute("d", MOUTHS[mood]);
    const col = MOOD_COLOR[mood];
    ring.setAttribute("fill", col);
    jet.setAttribute("fill", col);
    hoverGlow.setAttribute("fill", col);
    const [top, front, right] = tri(col);
    bits.forEach((g) => {
      const faces = g.querySelectorAll("polygon");
      faces[0].setAttribute("fill", front);
      faces[1].setAttribute("fill", right);
      faces[2].setAttribute("fill", top);
    });
  }

  // ---- Talking ----------------------------------------------------------------------
  let mouthTimer = null;
  let closeTimer = null;
  function mouthPulse() {
    if (!speaking) return;
    mouth.setAttribute("d", OPEN[Math.floor(Math.random() * OPEN.length)]);
    mouth.classList.add("open");
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      mouth.setAttribute("d", MOUTHS[mood]);
      mouth.classList.remove("open");
    }, 90 + Math.random() * 60);
  }
  function setSpeaking(on) {
    speaking = on;
    svg.classList.toggle("speaking", on);
    clearInterval(mouthTimer);
    if (on) {
      mouthTimer = setInterval(mouthPulse, 170); // some browsers send no word events
    } else {
      clearTimeout(closeTimer);
      mouth.classList.remove("open");
      mouth.setAttribute("d", MOUTHS[mood]);
    }
  }
  function setReading(on) { reading = on; svg.classList.toggle("reading", on); }

  let waveStart = -1;
  function wave() { waveStart = performance.now(); }

  // ---- Eyes follow the pointer ---------------------------------------------------------
  function lookAt(clientX, clientY) {
    if (mood === "happy") return;
    const r = svg.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, (clientX - (r.left + r.width / 2)) / (r.width / 2)));
    const dy = Math.max(-1, Math.min(1, (clientY - (r.top + r.height * 0.35)) / (r.height / 2)));
    look = [dx * 3, dy * 3];
    drawEyes();
  }

  // ---- Blinking ------------------------------------------------------------------------
  let blinkUntil = 0;
  (function scheduleBlink() {
    setTimeout(() => { blinkUntil = performance.now() + 140; scheduleBlink(); }, 2500 + Math.random() * 3500);
  })();

  // ---- Animation loop ----------------------------------------------------------------
  // Each pose value eases towards its target, so changes look smooth.
  const pose = { front: 0, back: 0, headTilt: 0, headY: 0, book: 0, spin: 1 };
  function targets() {
    const t = { front: 0, back: 0, headTilt: 0, headY: 0, book: 0, spin: 1 };
    if (mood === "thinking") { t.headTilt = -4; t.spin = 3; }
    if (mood === "listening") { t.headTilt = 5; }
    if (mood === "surprised") { t.headY = -5; t.spin = 4; }
    if (mood === "sad") { t.headTilt = 3; t.headY = 3; t.spin = 0.4; }
    if (mood === "happy") { t.spin = 2; }
    if (reading) { t.front = 30; t.back = 32; t.headTilt = -3; t.headY = 2; t.book = 1; }
    return t;
  }

  let last = performance.now();
  let orbit = 0;
  const fx = (n) => n.toFixed(1);
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const s = now / 1000;
    const goal = targets();
    const k = 1 - Math.exp(-dt * 9);
    for (const key in pose) pose[key] += (goal[key] - pose[key]) * k;

    // hovering
    const bob = calm ? 0 : Math.sin(s * 2.1) * 5 + (speaking ? Math.sin(s * 14) * 0.8 : 0);
    bot.setAttribute("transform", `translate(0 ${(-bob).toFixed(2)})`);
    const sc = 1 - bob / 40;
    shadow.setAttribute("rx", fx(44 * sc));
    shadow.setAttribute("ry", fx(20 * sc));
    hoverGlow.setAttribute("opacity", (0.28 + 0.1 * Math.sin(s * 6)).toFixed(2));
    jet.setAttribute("opacity", (0.75 + 0.25 * Math.sin(s * 18)).toFixed(2));
    lamp.setAttribute("opacity", Math.sin(s * 1.3) > 0.985 ? 0.6 : 1);
    ring.setAttribute("opacity", (0.45 + 0.3 * Math.sin(s * (speaking ? 10 : 3))).toFixed(2));

    // arms (a wave takes over the front arm for 1.6 s)
    let front = pose.front;
    if (waveStart >= 0) {
      const w = (now - waveStart) / 1600;
      if (w >= 1) waveStart = -1;
      else {
        const lift = Math.sin((Math.min(1, w * 4) * Math.PI) / 2) * (w > 0.8 ? (1 - w) / 0.2 : 1);
        front = front * (1 - lift) + lift * (-150 + 15 * Math.sin(w * Math.PI * 8));
      }
    }
    frontArm.setAttribute("transform", `rotate(${fx(front)} ${fx(frontPivot[0])} ${fx(frontPivot[1])})`);
    backArm.setAttribute("transform", `rotate(${fx(pose.back)} ${fx(backPivot[0])} ${fx(backPivot[1])})`);

    // head
    const nod = speaking && !calm ? Math.sin(s * 7) * 1.2 : 0;
    head.setAttribute("transform", `translate(0 ${(pose.headY + nod).toFixed(2)}) rotate(${pose.headTilt.toFixed(2)} ${fx(headPivot[0])} ${fx(headPivot[1])})`);
    if (now < blinkUntil) eyes.setAttribute("transform", "translate(0 22) scale(1 0.1) translate(0 -22)");
    else eyes.removeAttribute("transform");

    // book
    book.setAttribute("opacity", pose.book.toFixed(2));
    book.setAttribute("transform", `translate(0 ${fx((1 - pose.book) * 14)})`);

    // listening waves
    waveArcs.forEach((arc, i) => {
      const p = (s * 0.9 + i * 0.2) % 1;
      arc.setAttribute("opacity", mood === "listening" ? (Math.sin(p * Math.PI) * 0.9).toFixed(2) : 0);
    });

    // orbiting data cubes
    orbit += dt * pose.spin * (calm ? 0.3 : 1.4);
    bits.forEach((g, i) => {
      const a = orbit + (i * Math.PI * 2) / 3;
      const [x, y] = P(Math.cos(a) * 40, Math.sin(a) * 40, 172 + Math.sin(s * 2 + i) * 4);
      g.setAttribute("transform", `translate(${fx(x)} ${fx(y)})`);
      // cubes on the far side of the orbit go behind the head
      const behind = Math.cos(a) + Math.sin(a) < 0;
      if (behind !== g._behind) {
        g._behind = behind;
        if (behind) bot.insertBefore(g, head); else bot.appendChild(g);
      }
    });

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  setMood("neutral");
  window.Scene = { setMood, setSpeaking, setReading, wave, mouthPulse, lookAt, svg, get mood() { return mood; } };
})();
