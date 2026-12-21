// The everyday examples: small moving drawings. Each is drawn round (0, 0), about 520 wide
// and 400 tall, and depends only on the time t in seconds.
(function () {
  const INK = "#1c2130", RED = "#d5301c", BLUE = "#2f7fd6", SKIN = "#c98d62", GREY = "#8d95a5", TAU = Math.PI * 2;
  let g;
  const sin = Math.sin, cos = Math.cos;
  const wave = (t, s = 1) => (1 - cos(t * TAU * s)) / 2;                    // smoothly 0, 1, 0
  function shape(f, fill, line = INK, w = 6) {
    g.beginPath(); f(); g.lineJoin = g.lineCap = "round";
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(); }
  }
  const dot = (x, y, r, fill, line, w) => shape(() => g.arc(x, y, r, 0, TAU), fill, line, w);
  const oval = (x, y, a, b, fill, line, w) => shape(() => g.ellipse(x, y, a, b, 0, 0, TAU), fill, line, w);
  const box = (x, y, w, h, r, fill, line, lw) => shape(() => g.roundRect(x, y, w, h, r), fill, line, lw);
  const path = (pts, line, w = 6, fill) => shape(() => pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))), fill, line, w);
  function at(x, y, turn, f, size = 1) { g.save(); g.translate(x, y); g.rotate(turn); g.scale(size, size); f(); g.restore(); }
  const drop = (x, y, s, c = BLUE) => shape(() => { g.moveTo(x, y - s * 1.6); g.quadraticCurveTo(x + s * 1.3, y, x, y + s * 0.7); g.quadraticCurveTo(x - s * 1.3, y, x, y - s * 1.6); }, c, null);
  function face(x, y, r, skin = SKIN, hair = "#3a2618") {
    dot(x, y, r, skin); shape(() => g.arc(x, y, r, Math.PI * 1.02, Math.PI * 1.98), hair);
    dot(x - r * 0.35, y + r * 0.1, r * 0.09, INK, null); dot(x + r * 0.35, y + r * 0.1, r * 0.09, INK, null);
    shape(() => g.arc(x, y + r * 0.25, r * 0.4, 0.3, Math.PI - 0.3), null, INK, 5);
  }

  // One bike for three parts: the foot, the leg and the pedals each take a turn in red.
  function bike(t, hot) {
    const a = t * 3.2, C = [20, 95], P = [C[0] + 62 * cos(a), C[1] + 62 * sin(a)], hip = [-60, -150];
    const foot = [P[0], P[1] - 16], d = Math.hypot(foot[0] - hip[0], foot[1] - hip[1]), L = 172;
    const m = Math.sqrt(Math.max(0, L * L - d * d / 4)), ux = (foot[0] - hip[0]) / d, uy = (foot[1] - hip[1]) / d;
    const knee = [(hip[0] + foot[0]) / 2 + uy * m, (hip[1] + foot[1]) / 2 - ux * m];
    for (const x of [-165, 190]) { dot(x, 95, 88, null, GREY, 12); for (let i = 0; i < 5; i++) path([[x, 95], [x + 84 * cos(a * 0.8 + i * TAU / 5), 95 + 84 * sin(a * 0.8 + i * TAU / 5)]], GREY, 3); }
    path([[-165, 95], [-70, -60], [140, -70], C, [-165, 95]], BLUE, 12); path([[-70, -60], C], BLUE, 12); path([[190, 95], [128, -110], [165, -125]], BLUE, 12);
    path([[-76, -62], [-86, -105]], INK, 10); box(-128, -122, 84, 20, 10, INK, null);
    const crank = hot === "crank" ? RED : INK;
    dot(...C, 34, "#fff", crank, 10); path([[C[0] - 62 * cos(a), C[1] - 62 * sin(a)], P], crank, 14); box(P[0] - 30, P[1] - 9, 60, 16, 6, crank, null);
    path([hip, knee, foot], INK, 50); path([hip, knee, foot], hot === "leg" ? RED : "#4a6fa8", 38);
    at(foot[0], foot[1], 0, () => shape(() => { g.moveTo(-26, 12); g.lineTo(-24, -24); g.lineTo(14, -22); g.quadraticCurveTo(52, -10, 52, 12); g.closePath(); }, hot === "foot" ? RED : "#fff"));
    if (hot === "foot" && cos(a) > 0.1) at(P[0] + 95, P[1] - 40, 0, () => { path([[0, -45], [0, 35]], RED, 13); path([[-22, 12], [0, 38], [22, 12]], RED, 13); });
  }

  const P = {
    block(t) {
      path([[-215, -60], [0, -190], [215, -60]], INK, 8, RED); box(-185, -60, 370, 240, 6, "#fbe3b0");
      [[-160, -40], [15, -40], [-160, 70], [15, 70]].forEach(([x, y], i) => {
        const on = Math.floor(t * 1.6) % 4 === [0, 2, 3, 1][i];
        box(x, y, 145, 95, 6, on ? "#ffe14d" : "#cfe3f5");
        g.save(); g.beginPath(); g.rect(x + 3, y + 3, 139, 89); g.clip();
        face(x + 72, y + 62 - (on ? 14 * Math.abs(sin(t * 8)) : 0), 30, ["#c98d62", "#8a5a3a", "#f0c09a", "#b87a50"][i], ["#3a2618", "#15100c", "#b5652f", "#222"][i]); g.restore();
      });
    },
    piston: (t) => bike(t, "foot"), rod: (t) => bike(t, "leg"), crank: (t) => bike(t, "crank"),
    flywheel(t) {
      const a = t * 2.4; oval(0, 120, 215, 62, "#b8bfcb", null); box(-14, 60, 28, 55, 4, GREY);
      oval(0, 62, 210, 62, INK, null); oval(0, 46, 210, 62, RED);
      for (let i = 0; i < 6; i++) { const b = a + i * TAU / 6; path([[0, 46], [205 * cos(b), 46 + 60 * sin(b)]], "#ffb3a5", 5); }
      const things = [];
      for (let i = 0; i < 4; i++) { const b = a + i * TAU / 4 + 0.4; things.push([170 * cos(b), 46 + 50 * sin(b), i]); }
      things.sort((p, q) => p[1] - q[1]).forEach(([x, y, i]) => {
        if (i % 2) { path([[x, y], [x, y - 95]], INK, 12); path([[x, y], [x, y - 95]], "#ffcf33", 6); return; }
        path([[x, y - 14], [x, y - 65]], INK, 46); path([[x, y - 14], [x, y - 65]], i ? BLUE : "#3f9b57", 36); face(x, y - 118, 32, i ? "#8a5a3a" : "#f0c09a", i ? "#15100c" : "#b5652f");
      });
      shape(() => g.ellipse(0, 40, 245, 95, 0, 0.35, 1.1), null, INK, 7); path([[78, 145], [110, 126], [92, 105]], INK, 7);
    },
    head(t) {
      const lift = 5 * Math.abs(sin(t * 9));
      for (let i = 0; i < 3; i++) { const u = (t * 0.6 + i / 3) % 1, s = i % 2 ? 1 : -1; g.globalAlpha = 1 - u; dot(s * (170 + u * 50), -30 - u * 100, 14 + u * 22, "#fff", GREY, 4); g.globalAlpha = 1; }
      box(-215, 5, 60, 26, 12, INK, null); box(155, 5, 60, 26, 12, INK, null);
      box(-165, -40, 330, 190, 34, BLUE);
      shape(() => { g.moveTo(-178, -46 - lift); g.quadraticCurveTo(0, -150 - lift, 178, -46 - lift); g.closePath(); }, RED); dot(0, -114 - lift, 18, INK, null);
      for (let i = -2; i <= 2; i++) { const h = 34 + 12 * sin(t * 12 + i * 2); shape(() => { g.moveTo(i * 60 - 17, 192); g.quadraticCurveTo(i * 60 - 12, 178, i * 60, 192 - h); g.quadraticCurveTo(i * 60 + 12, 178, i * 60 + 17, 192); g.closePath(); }, "#ff8a1f", null); }
    },
    valve(t) {
      const u = (t * 0.4) % 1, inn = u < 0.5, k = sin((u % 0.5) * TAU);
      box(-230, -170, 460, 340, 8, "#fbe3b0");
      [[-190, "IN", BLUE, inn ? k : 0], [30, "OUT", "#e0701f", inn ? 0 : k]].forEach(([x, w, c, o]) => {
        box(x, -110, 160, 280, 4, "#2b2f3d");
        const move = (u % 0.5) * 2;
        if (o > 0.05) { const s = w === "IN" ? 1.25 - move * 0.6 : 0.65 + move * 0.6; at(x + 80, 170, 0, () => { path([[0, -20], [0, -70]], "#3f9b57", 48); face(0, -125, 34); }, s); }
        const wide = 160 * (1 - 0.82 * o);
        shape(() => { g.moveTo(x, -110); g.lineTo(x + wide, -110 + 26 * o); g.lineTo(x + wide, 170 + 22 * o); g.lineTo(x, 170); g.closePath(); }, c);
        dot(x + wide * 0.84, 40, 7, "#ffe14d", INK, 3);
        g.fillStyle = INK; g.font = "600 40px Fredoka"; g.textAlign = "center"; g.fillText(w, x + 80, -126);
      });
    },
    cam(t) {
      const a = t * 1.5; box(-220, 60, 440, 120, 14, "#a8693a"); box(-190, -20, 380, 100, 44, "#e3b84a");
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
        const b = (a + i * 1.05 + j * TAU / 3) % TAU, y = 30 - 50 * sin(b), x = -150 + i * 60;
        if (cos(b) > -0.2) dot(x, y, 8, INK, null);
        const near = Math.abs(b - Math.PI / 2);
        if (near < 0.45) { const u = (b - Math.PI / 2 + 0.45) / 0.9; at(x, -90 - u * 75, 0.1, () => { g.globalAlpha = 1 - u * 0.7; oval(0, 0, 13, 10, RED, null); path([[12, -2], [12, -48], [30, -38]], RED, 6); g.globalAlpha = 1; }); }
        }
      for (let i = 0; i < 6; i++) { let up = 0; for (let j = 0; j < 3; j++) up = Math.max(up, 1 - Math.abs(((a + i * 1.05 + j * TAU / 3) % TAU) - Math.PI / 2) / 0.3); path([[-150 + i * 60, -75 - 12 * up], [-150 + i * 60, -30 - 10 * up]], up > 0 ? RED : GREY, 14); }
      box(-190, -92, 380, 20, 8, "#8d95a5"); at(235, 30, a, () => { path([[0, 0], [0, -60]], INK, 12); dot(0, -60, 15, RED); });
    },
    belt(t) {
      const a = t * 2, A = [-130, 0, 100], B = [170, 0, 50], th = Math.asin((A[2] - B[2]) / 300), top = 300 * cos(th), s1 = Math.PI + 2 * th, s2 = Math.PI - 2 * th;
      const gear = (x, r, rot, c) => at(x, 0, rot, () => { for (let i = 0; i < r / 6; i++) { const b = i / (r / 6 | 0) * TAU; path([[0, 0], [(r - 2) * cos(b), (r - 2) * sin(b)]], INK, 9); } dot(0, 0, r - 14, c); for (let i = 0; i < 4; i++) dot((r - 14) * 0.55 * cos(i * TAU / 4), (r - 14) * 0.55 * sin(i * TAU / 4), r * 0.15, "#fff", INK, 4); dot(0, 0, 9, INK, null); });
      gear(A[0], A[2], a, RED); gear(B[0], B[2], a * 2, BLUE);
      const len = 2 * top + A[2] * s1 + B[2] * s2, n = 44;
      const where = (d) => {
        d = ((d % len) + len) % len; const up = -Math.PI / 2 + th;
        const on = (q, b) => [q[0] + q[2] * cos(b), q[2] * sin(b)];
        if (d < top) { const p = on(A, up), q = on(B, up), u = d / top; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; }
        d -= top; if (d < B[2] * s2) return on(B, up + d / B[2]);
        d -= B[2] * s2; if (d < top) { const p = on(B, -up), q = on(A, -up), u = d / top; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; }
        return on(A, -up + (d - top) / A[2]);
      };
      for (let i = 0; i < n; i++) { const p = where(i / n * len + a * A[2]), q = where((i + 0.62) / n * len + a * A[2]); path([p, q], INK, i % 2 ? 15 : 9); if (i % 2) path([p, q], "#c9ced8", 6); }
    },
    cover(t) {
      const o = 1.1 * wave(t, 0.28);
      box(-190, -20, 380, 190, 26, BLUE); box(-168, -20, 336, 60, 8, "#fff");
      dot(-95, 2, 42, RED); path([[-95, -40], [-88, -62]], "#5a3a20", 7);
      path([[-20, 30], [40, -50], [100, 30], [-20, 30]], INK, 6, "#f2c879"); path([[2, 0], [78, 0]], "#3f9b57", 12); path([[128, 30], [142, -46]], INK, 28); path([[128, 30], [142, -46]], "#ff8a1f", 17);
      box(-190, 30, 380, 140, 26, BLUE); box(-32, 62, 64, 34, 8, "#ffe14d");
      at(-190, -20, -o, () => { box(0, -66, 380, 68, 26, "#5ea3ea"); box(150, -88, 80, 24, 10, INK, null); });
    },
    intake: (t) => breath(t, true), exhaust: (t) => breath(t, false),
    fuel(t) {
      const u = (t * 0.8) % 1, press = u < 0.35 ? sin(u / 0.35 * Math.PI) : 0;
      box(-185, 0, 150, 185, 30, "#9fd4f5"); box(-179, 60, 138, 119, 24, BLUE, null); box(-150, -52, 80, 56, 8, "#fff");
      box(-170, -112, 150, 62, 12, RED); box(-24, -100, 34, 26, 5, INK, null);
      at(-40, -52, 0.5 * press, () => path([[0, 0], [18, 34], [4, 72]], RED, 17));
      for (let i = 0; i < 46; i++) { const v = (u * 1.25 - 0.08 - (i % 7) * 0.012), s = ((i * 0.618) % 1) - 0.5, q = 0.5 + ((i * 0.37) % 1) * 0.5; if (v > 0 && v < 1) { g.globalAlpha = 1 - v; dot(18 + v * 235 * q, -87 + s * 210 * v * q + v * v * 30, 5 + (i % 3) * 2, BLUE, null); } } g.globalAlpha = 1;
    },
    plug(t) {
      const u = (t * 0.7) % 1, on = u < 0.1 || (u > 0.16 && u < 0.34);
      box(-245, -185, 490, 370, 26, on ? "#fff2b0" : "#28304a", null);
      if (on) path([[10, -40], [-50, 60], [0, 60], [-35, 165], [75, 30], [22, 30], [60, -40], [10, -40]], INK, 6, "#ffcf33");
      for (const [x, y, r] of [[-110, -70, 58], [-30, -105, 74], [70, -85, 66], [135, -55, 44]]) dot(x, y, r, "#8d97ab", null); box(-160, -70, 340, 62, 31, "#8d97ab", null);
      if (!on) for (let i = 0; i < 9; i++) { const y = ((i * 0.31 + t * 1.3) % 1) * 170; path([[-140 + i * 34, 5 + y], [-148 + i * 34, 27 + y]], "#6fb2ee", 5); }
    },
    water(t) {
      box(-60, -190, 40, 90, 6, GREY); path([[-40, -112], [70, -112], [70, -60]], INK, 50); path([[-40, -112], [70, -112], [70, -64]], "#c9ced8", 38); box(-78, -205, 76, 24, 10, BLUE);
      box(48, -46, 44, 112, 4, "#7cc4f5", null); for (let i = 0; i < 4; i++) { const y = ((t * 2 + i / 4) % 1) * 105; path([[56 + (i % 2) * 24, -40 + y], [56 + (i % 2) * 24, -22 + y]], "#fff", 5); }
      at(0, 6 * sin(t * 3), 0, () => { path([[-240, 128], [-60, 108]], INK, 70); path([[-240, 128], [-60, 108]], RED, 58); box(-70, 66, 140, 66, 28, SKIN); for (let i = 0; i < 4; i++) box(48, 60 + i * 19, 112 - Math.abs(i - 1) * 12, 22, 11, SKIN, INK, 4); });
      for (let i = 0; i < 8; i++) { const u = (t * 1.1 + i / 8) % 1, s = i % 2 ? 1 : -1; drop(72 + s * (20 + u * 85), 62 - 90 * u + 190 * u * u, 9); }
      g.globalAlpha = 0.9; for (let i = 0; i < 3; i++) { const u = (t * 0.5 + i / 3) % 1; g.globalAlpha = 1 - u; shape(() => { g.moveTo(-50 + i * 14, 50 - u * 80); g.quadraticCurveTo(-68 + i * 14, 30 - u * 80, -50 + i * 14, 10 - u * 80); }, null, GREY, 6); } g.globalAlpha = 1;
    },
    pan(t) {
      const u = (t * 0.42) % 1, X = (k) => -165 + 350 * k, Y = (k) => -120 + 255 * (k < 0.85 ? k * k * (3 - 2 * k) : 0.939 + (k - 0.85) * 0.1);
      const pts = Array.from({ length: 30 }, (_, i) => [X(i / 29), Y(i / 29)]);
      path([[-205, -118], [-205, 180]], INK, 11); path([[-160, -110], [-160, 180]], INK, 11); for (let i = 0; i < 5; i++) path([[-205, -60 + i * 52], [-160, -60 + i * 52]], INK, 8);
      oval(170, 165, 95, 24, "#7cc4f5", BLUE);
      path(pts, INK, 40); path(pts, "#ffcf33", 28); path(pts.map(([x, y]) => [x, y - 9]), "#7cc4f5", 12);
      for (let i = 0; i < 7; i++) { const k = (t * 0.8 + i / 7) % 1; dot(X(k), Y(k) - 11, 5, "#fff", null); }
      const k = Math.min(1, u * 1.35) ** 1.4, x = X(k), y = Y(k) - 28;
      path([[x + 4, y], [x + 52, y + 24 * sin(k * 3)]], INK, 32); path([[x + 4, y], [x + 52, y + 24 * sin(k * 3)]], "#4a6fa8", 22); path([[x, y - 6], [x - 6, y - 50]], INK, 46); path([[x, y - 6], [x - 6, y - 50]], RED, 35);
      path([[x - 6, y - 46], [x + 28, y - 88]], SKIN, 15); face(x - 6, y - 95, 31);
      if (k > 0.96) for (let i = 0; i < 6; i++) drop(X(1) - 40 + i * 22, 118 - 36 * ((t * 3 + i * 0.3) % 1), 9);
    },
    alternator(t) {
      const a = t * 4, glow = 0.8 + 0.2 * sin(t * 25);
      g.globalAlpha = glow; path([[95, -112], [265, -190], [265, 10], [95, -62]], null, 0, "#ffe88a"); g.globalAlpha = 1;
      dot(-60, 50, 130, "#fff", INK, 22); dot(-60, 50, 113, null, GREY, 6); for (let i = 0; i < 8; i++) path([[-60, 50], [-60 + 110 * cos(a + i * TAU / 8), 50 + 110 * sin(a + i * TAU / 8)]], GREY, 4); dot(-60, 50, 16, INK, null);
      path([[-60, 50], [0, -170], [50, -170]], BLUE, 15);
      at(66, -10, 0.5, () => { box(-20, -6, 40, 74, 10, GREY); box(-13, -30, 26, 26, 4, INK, null); });
      path([[74, 20], [128, 10], [118, -50], [82, -80]], RED, 6);
      box(28, -122, 70, 70, 16, INK, null); oval(98, -87, 15, 38, "#ffe14d");
      const u = (t * 1.5) % 1; at(128 - 10 * u, 10 - 60 * u, 0, () => dot(0, 0, 9, "#ffcf33", INK, 3));
    }
  };
  function breath(t, inn) {
    const u = (t * 0.45) % 1, k = sin(u * Math.PI), sk = inn ? "#f0c09a" : SKIN;
    box(-190, 105, 200, 110, 40, inn ? "#3f9b57" : RED); if (!inn) box(-172, 88, 160, 42, 20, "#ffcf33");
    dot(-90, 0, 105, sk); if (inn) shape(() => g.arc(-90, 0, 105, Math.PI * 0.95, Math.PI * 1.85), "#b5652f"); else { shape(() => g.arc(-90, 0, 110, Math.PI * 1.02, Math.PI * 1.98), BLUE); box(-205, -26, 230, 36, 16, "#fff"); dot(-90, -122, 22, "#fff"); }
    dot(-32, 0 + (inn ? -8 : 20), 9, INK, null); dot(-60, 50, 22 + (inn ? 9 : 5) * k, inn ? "#f59b86" : "#d9765a", null);
    oval(6, 48, 9 + 7 * k, 11 + 9 * k, "#7a2a20", INK, 5);
    for (let i = 0; i < 9; i++) {
      const v = (t * 0.9 + i / 9) % 1, w = inn ? 1 - v : v, s = ((i * 0.618) % 1) - 0.5, x = 32 + w * 215, y = 48 + s * 190 * w;
      g.globalAlpha = Math.max(0, sin(v * Math.PI)) * 0.95;
      if (inn) { path([[x + 34, y + s * 26], [x, y]], BLUE, 8); path([[x + 14, y - 10], [x, y], [x + 16, y + 9]], BLUE, 8); }
      else dot(x, y - w * 30, 12 + w * 34, "#fff", GREY, 4);
    }
    g.globalAlpha = 1;
  }
  window.drawPicture = (ctx, id, t) => { g = ctx; g.save(); P[id](t); g.restore(); };
})();
