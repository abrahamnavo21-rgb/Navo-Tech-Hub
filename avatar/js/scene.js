// =========================================================================
// Navo Bot — the isometric scene (pure SVG, no libraries)
// =========================================================================
// Everything is built from 3D boxes that are projected to the screen with an
// isometric projection: x runs down-right, y runs down-left, z runs up.
// The robot's face is drawn flat and then "skewed" onto the front of its
// head, so expressions are easy to change.
//
// Public API (window.Scene):
//   setMood(mood)        neutral | happy | thinking | surprised | sad | listening
//   setSpeaking(bool)    moves the mouth while talking
//   setReading(bool)     holds an open book
//   wave()               waves the arm once
//   mouthPulse()         opens the mouth for one syllable (call on each word)
//   lookAt(clientX, clientY)  eyes follow the pointer

(function () {
  const NS = "http://www.w3.org/2000/svg";
  const C = Math.cos(Math.PI / 6); // 0.866
  const S = 0.5;
  const svg = document.getElementById("scene");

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

  // An isometric box. colors = [top, left(front), right(side)]
  function box(parent, x, y, z, w, d, hgt, colors, cls) {
    const g = h("g", cls ? { class: cls } : {}, parent);
    const [top, left, right] = colors;
    h("polygon", { points: pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + hgt], [x, y + d, z + hgt]]), fill: left }, g);
    h("polygon", { points: pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + hgt], [x + w, y, z + hgt]]), fill: right }, g);
    h("polygon", { points: pts([[x, y, z + hgt], [x + w, y, z + hgt], [x + w, y + d, z + hgt], [x, y + d, z + hgt]]), fill: top }, g);
    return g;
  }
  // A group whose 2D drawing lands on the plane y = yf, starting at x = x0,
  // z = zTop (u goes along +x, v goes down).
  function facePlane(parent, x0, yf, zTop) {
    const [e, f] = P(x0, yf, zTop);
    return h("g", { transform: `matrix(${C},${S},0,1,${e.toFixed(2)},${f.toFixed(2)})` }, parent);
  }
  // Same for the side plane x = xf. Drawing starts at the near edge y = yMax
  // and u runs towards -y, so text reads left to right.
  function sidePlane(parent, xf, yMax, zTop) {
    const [e, f] = P(xf, yMax, zTop);
    return h("g", { transform: `matrix(${C},${-S},0,1,${e.toFixed(2)},${f.toFixed(2)})` }, parent);
  }

  // ---- Palette ------------------------------------------------------------
  const BODY = ["#f4f7fd", "#d5ddef", "#b3bfd9"];
  const DARK = ["#5b6787", "#3e4866", "#2f3753"];
  const ACCENT = ["#7fa6ff", "#5b8cff", "#3f6ee0"];
  const FLOOR = ["#2b3352", "#1f2640", "#171c31"];

  // ---- Defs (glow) ----------------------------------------------------------
  const defs = h("defs", {}, svg);
  const glow = h("filter", { id: "glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
  h("feGaussianBlur", { stdDeviation: "3", result: "b" }, glow);
  const merge = h("feMerge", {}, glow);
  h("feMergeNode", { in: "b" }, merge);
  h("feMergeNode", { in: "SourceGraphic" }, merge);

  // ---- Platform -----------------------------------------------------------
  const world = h("g", { class: "world" }, svg);
  box(world, -130, -130, -16, 260, 260, 16, FLOOR);
  const grid = h("g", { class: "grid" }, world);
  for (let i = -130; i <= 130; i += 26) {
    h("polyline", { points: pts([[i, -130, 0], [i, 130, 0]]) }, grid);
    h("polyline", { points: pts([[-130, i, 0], [130, i, 0]]) }, grid);
  }
  // glowing edge
  h("polyline", { class: "edge", points: pts([[-130, 130, 0], [130, 130, 0], [130, -130, 0]]) }, world);

  // ---- Bookshelf (left side, facing you) ----------------------------------
  const shelf = h("g", { class: "shelf" }, world);
  const WOOD = ["#c89463", "#a8723f", "#87592e"];
  const BOOKS = ["#ff7a7a", "#ffd166", "#6ee7b7", "#7fa6ff", "#c084fc", "#f472b6", "#5eead4"];
  const SX = -98; // the open front of the shelf is the plane x = SX
  box(shelf, -124, -74, 0, 26, 100, 132, WOOD);
  [8, 50, 92].forEach((zs, row) => {
    // dark opening
    h("polygon", { points: pts([[SX, -68, zs], [SX, 20, zs], [SX, 20, zs + 36], [SX, -68, zs + 36]]), fill: "#5a3a1c" }, shelf);
    let y = -66;
    let i = row * 3;
    while (y < 16) {
      const w = 6 + ((i * 7) % 5);
      const tall = 22 + ((i * 11) % 11);
      const col = BOOKS[i % BOOKS.length];
      const lean = i % 9 === 4; // one short, wide "lying down" book now and then
      box(shelf, SX - 16, y, zs, 15, Math.min(lean ? 16 : w, 18 - y), lean ? 7 : tall, [col, shade(col, -16), shade(col, -30)]);
      y += (lean ? 16 : w) + 1;
      i++;
    }
  });

  // ---- Desk with lamp (back-right) ----------------------------------------
  const desk = h("g", { class: "desk" }, world);
  box(desk, 50, -120, 0, 8, 8, 52, WOOD);
  box(desk, 106, -120, 0, 8, 8, 52, WOOD);
  box(desk, 50, -84, 0, 8, 8, 52, WOOD);
  box(desk, 106, -84, 0, 8, 8, 52, WOOD);
  box(desk, 44, -124, 52, 76, 52, 6, WOOD);
  // stack of books
  box(desk, 60, -112, 58, 30, 22, 6, ["#ffd166", "#e8b341", "#c99a2c"]);
  box(desk, 62, -110, 64, 26, 20, 6, ["#6ee7b7", "#4fc99a", "#36a67c"]);
  box(desk, 59, -113, 70, 30, 22, 5, ["#ff7a7a", "#e35b5b", "#c24646"]);
  // lamp
  box(desk, 100, -116, 58, 12, 12, 3, DARK);
  h("line", { x1: P(106, -110, 61)[0], y1: P(106, -110, 61)[1], x2: P(106, -110, 96)[0], y2: P(106, -110, 96)[1], stroke: "#3e4866", "stroke-width": 3 }, desk);
  h("circle", { cx: P(106, -110, 98)[0], cy: P(106, -110, 98)[1], r: 9, fill: "#ffe8a3", filter: "url(#glow)", class: "lamp" }, desk);

  // ---- Robot --------------------------------------------------------------
  h("ellipse", { class: "shadow", cx: 0, cy: 6, rx: 54, ry: 24 }, world);
  const robot = h("g", { class: "robot" }, world);

  // legs + feet (back one first)
  box(robot, -20, -10, 0, 14, 22, 9, DARK);
  box(robot, -17, -6, 9, 9, 12, 32, BODY);
  box(robot, 6, -10, 0, 14, 22, 9, DARK);
  box(robot, 8, -6, 9, 9, 12, 32, BODY);

  // back arm (behind the body)
  const backArm = h("g", { class: "arm back-arm" }, robot);
  box(backArm, -36, -6, 50, 11, 12, 46, BODY);
  box(backArm, -37, -7, 42, 13, 14, 10, ACCENT);
  setOrigin(backArm, P(-30, 0, 94));

  // body
  box(robot, -25, -18, 40, 50, 36, 62, BODY);
  // chest screen on the front face
  const chest = facePlane(robot, -25, 18, 92);
  h("rect", { x: 10, y: 8, width: 30, height: 26, rx: 5, fill: "#1b2140" }, chest);
  const heart = h("circle", { class: "core", cx: 25, cy: 21, r: 7, fill: "#5b8cff", filter: "url(#glow)" }, chest);
  h("rect", { x: 6, y: 40, width: 38, height: 4, rx: 2, fill: "#b3bfd9" }, chest);
  // brand on the side
  const side = sidePlane(robot, 25, 18, 92);
  h("text", { x: 18, y: 26, "font-size": 9, "font-weight": 700, fill: "#5b6787", "text-anchor": "middle" }, side).textContent = "NAVO";

  // neck
  box(robot, -7, -7, 102, 14, 14, 6, DARK);

  // head
  const head = h("g", { class: "head" }, robot);
  box(head, -30, -24, 108, 60, 48, 50, BODY);
  // ear lights
  box(head, -40, -8, 122, 10, 16, 20, ACCENT);
  box(head, 30, -8, 122, 8, 16, 20, ACCENT);
  // antenna
  const [ax, ay] = P(0, 0, 158);
  const [bx, by] = P(0, 0, 182);
  h("line", { x1: ax, y1: ay, x2: bx, y2: by, stroke: "#3e4866", "stroke-width": 3, "stroke-linecap": "round" }, head);
  const bulb = h("circle", { class: "bulb", cx: bx, cy: by - 4, r: 6, fill: "#5b8cff", filter: "url(#glow)" }, head);

  setOrigin(head, P(0, 0, 106));

  // face (drawn flat, mapped onto the front of the head, 60 x 50 units)
  const face = facePlane(head, -30, 24, 158);
  h("rect", { x: 5, y: 5, width: 50, height: 40, rx: 9, fill: "#141a33" }, face);
  const brows = h("g", { class: "brows" }, face);
  const browL = h("path", {}, brows);
  const browR = h("path", {}, brows);
  const eyes = h("g", { class: "eyes", filter: "url(#glow)" }, face);
  const eyeL = h("g", {}, eyes);
  const eyeR = h("g", {}, eyes);
  const cheeks = h("g", { class: "cheeks" }, face);
  h("ellipse", { cx: 12, cy: 32, rx: 4, ry: 2.5 }, cheeks);
  h("ellipse", { cx: 48, cy: 32, rx: 4, ry: 2.5 }, cheeks);
  const mouth = h("path", { class: "mouth", filter: "url(#glow)" }, face);

  // front arm (in front of the body)
  const frontArm = h("g", { class: "arm front-arm" }, robot);
  box(frontArm, 25, -6, 50, 11, 12, 46, BODY);
  box(frontArm, 24, -7, 42, 13, 14, 10, ACCENT);
  setOrigin(frontArm, P(30, 0, 94));

  // the book the robot reads from
  const book = h("g", { class: "book" }, robot);
  h("polygon", { points: pts([[-26, 32, 62], [0, 40, 58], [0, 40, 88], [-26, 32, 92]]), fill: "#5b8cff" }, book);
  h("polygon", { points: pts([[0, 40, 58], [26, 32, 62], [26, 32, 92], [0, 40, 88]]), fill: "#3f6ee0" }, book);
  h("polygon", { points: pts([[-24, 30, 92], [0, 37, 88], [24, 30, 92], [0, 33, 96]]), fill: "#fdf6e3" }, book);
  h("line", { x1: P(0, 40, 58)[0], y1: P(0, 40, 58)[1], x2: P(0, 40, 88)[0], y2: P(0, 40, 88)[1], stroke: "#ffd166", "stroke-width": 2 }, book);
  const bookTitle = facePlane(book, -22, 33, 86);
  h("text", { x: 10, y: 14, "font-size": 11, "text-anchor": "middle" }, bookTitle).textContent = "📖";

  // listening waves
  const waves = h("g", { class: "waves" }, robot);
  for (let i = 1; i <= 3; i++) {
    const [wx, wy] = P(-44, 0, 132);
    h("path", { d: `M ${wx - i * 8} ${wy - i * 7} q ${-i * 5} ${i * 7} 0 ${i * 14}`, style: `animation-delay:${i * 0.2}s` }, waves);
  }

  function setOrigin(el, [x, y]) { el.style.transformOrigin = `${x}px ${y}px`; }

  function shade(hex, pct) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + (c * pct) / 100)));
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  // ---- Expressions --------------------------------------------------------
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
  const BULB = { neutral: "#5b8cff", happy: "#6ee7b7", thinking: "#ffd166", surprised: "#f472b6", sad: "#7fa6ff", listening: "#ff7a7a" };

  let mood = "neutral";
  let speaking = false;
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
    bulb.setAttribute("fill", BULB[mood]);
    heart.setAttribute("fill", BULB[mood]);
  }

  // ---- Talking --------------------------------------------------------------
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
      // Steady flapping as a fallback: some browsers send no word events.
      mouthTimer = setInterval(mouthPulse, 170);
    } else {
      clearTimeout(closeTimer);
      mouth.classList.remove("open");
      mouth.setAttribute("d", MOUTHS[mood]);
    }
  }

  function setReading(on) { svg.classList.toggle("reading", on); }

  function wave() {
    svg.classList.remove("waving");
    void svg.getBoundingClientRect(); // restart the animation
    svg.classList.add("waving");
    setTimeout(() => svg.classList.remove("waving"), 1700);
  }

  // ---- Eyes follow the pointer ---------------------------------------------
  function lookAt(clientX, clientY) {
    if (mood === "happy") return;
    const r = svg.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height * 0.35;
    const dx = Math.max(-1, Math.min(1, (clientX - cx) / (r.width / 2)));
    const dy = Math.max(-1, Math.min(1, (clientY - cy) / (r.height / 2)));
    look = [dx * 3, dy * 3];
    drawEyes();
  }

  // ---- Blinking --------------------------------------------------------------
  function blink() {
    eyes.classList.add("blink");
    setTimeout(() => eyes.classList.remove("blink"), 140);
    setTimeout(blink, 2500 + Math.random() * 3500);
  }
  setTimeout(blink, 2000);

  setMood("neutral");
  window.Scene = { setMood, setSpeaking, setReading, wave, mouthPulse, lookAt, get mood() { return mood; } };
})();
