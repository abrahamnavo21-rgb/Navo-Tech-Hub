/* Hairy spider: every step is worked out live, and every hair is drawn by code.
   The feet grip real strands of the web, so when the web shakes, so do they. */
(function () {
  "use strict";

  var canvas = document.getElementById("c"), ctx = canvas.getContext("2d");
  var flyBtn = document.getElementById("fly"), pauseBtn = document.getElementById("pause");
  var TAU = Math.PI * 2, STEP = 1 / 120, MAX_FLIES = 6;

  var W, H, S;                    // screen size, and the spider's size unit
  var nodes, strands;             // the web
  var spider, flies = [], time = 0;
  var pointer = { x: 0, y: 0, until: -1 };
  var wander = { x: 0, y: 0, next: 0 };
  var paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function angleDiff(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }

  /* ---------- web ---------- */
  function buildWeb() {
    var cx = W * 0.5, cy = H * 0.46, spokes = 23, per = spokes * 2;
    var gap = S * 0.8, rings = Math.ceil(Math.hypot(W, H) * 0.56 / gap);
    nodes = [{ rx: cx, ry: cy, x: cx, y: cy, vx: 0, vy: 0, links: [] }];
    strands = [];
    var angles = [], i, r;
    for (i = 0; i < spokes; i++) angles.push((i + rand(-0.22, 0.22)) / spokes * TAU);
    function id(ring, k) { return 1 + (ring - 1) * per + (k + per) % per; }
    function link(a, b, spoke) {
      strands.push({ a: a, b: b, spoke: spoke });
      if (Math.random() < 0.12) nodes[b].dew = rand(0.8, 2);
      nodes[a].links.push(b); nodes[b].links.push(a);
    }
    for (r = 1; r <= rings; r++) {
      for (i = 0; i < per; i++) {
        var s = i >> 1, a = angles[s], rad = r * gap;
        if (i % 2) {               // the sagging middle of a cross-strand
          var next = angles[(s + 1) % spokes] + (s + 1 === spokes ? TAU : 0);
          rad *= Math.cos((next - a) / 2) * 0.985;
          a = (a + next) / 2;
        }
        var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        nodes.push({ rx: x, ry: y, x: x, y: y, vx: 0, vy: 0, links: [] });
      }
    }
    for (r = 1; r <= rings; r++) {
      for (i = 0; i < per; i++) {
        link(id(r, i), id(r, i + 1), false);
        if (i % 2 === 0) link(r === 1 ? 0 : id(r - 1, i), id(r, i), true);
      }
    }
  }

  function stepWeb(dt) {
    var i, j, n, m, ax, ay, damp = Math.exp(-2.6 * dt);
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; ax = 0; ay = 0;
      for (j = 0; j < n.links.length; j++) {
        m = nodes[n.links[j]];
        ax += (m.x - m.rx) - (n.x - n.rx); ay += (m.y - m.ry) - (n.y - n.ry);
      }
      n.vx = (n.vx + (ax * 420 - (n.x - n.rx) * 90) * dt) * damp;
      n.vy = (n.vy + (ay * 420 - (n.y - n.ry) * 90) * dt) * damp;
    }
    for (i = 0; i < nodes.length; i++) { n = nodes[i]; n.x += n.vx * dt; n.y += n.vy * dt; }
  }

  // Closest place on the web to (x, y), remembered as "this far along that strand".
  // Passing a leg's own direction makes it avoid spots that would cross its neighbours.
  function grip(x, y, dir) {
    var best = null, bd = Infinity;
    for (var i = 0; i < strands.length; i++) {
      var a = nodes[strands[i].a], b = nodes[strands[i].b];
      var dx = b.x - a.x, dy = b.y - a.y;
      var t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      var ex = a.x + dx * t - x, ey = a.y + dy * t - y, d = ex * ex + ey * ey;
      if (dir !== undefined && d < bd) {
        var off = angleDiff(Math.atan2(y + ey - spider.y, x + ex - spider.x), dir) * S * 5;
        d += off * off;
      }
      if (d < bd) { bd = d; best = { s: strands[i], t: t }; }
    }
    return best;
  }
  function gripPos(g) {
    var a = nodes[g.s.a], b = nodes[g.s.b];
    return { x: a.x + (b.x - a.x) * g.t, y: a.y + (b.y - a.y) * g.t };
  }
  function pluck(g, vx, vy) {
    var a = nodes[g.s.a], b = nodes[g.s.b];
    a.vx += vx * (1 - g.t); a.vy += vy * (1 - g.t);
    b.vx += vx * g.t; b.vy += vy * g.t;
  }

  /* ---------- spider ---------- */
  var LEGS = [ // angle from heading, reach, hip position along the body, knee direction
    { ang: 0.5, reach: 3.15, hip: 0.42, knee: 1 },
    { ang: 1.12, reach: 2.8, hip: 0.16, knee: 0.55 },
    { ang: 1.8, reach: 2.7, hip: -0.1, knee: -0.55 },
    { ang: 2.42, reach: 3.3, hip: -0.34, knee: -1 }
  ];

  function makeSpider() {
    spider = { x: W * 0.5, y: H * 0.46, a: -Math.PI / 2 + 0.4, v: 0, turn: 0, legs: [], wrapping: null };
    for (var i = 0; i < 8; i++) {
      var side = i < 4 ? -1 : 1, k = i % 4;
      var leg = { side: side, d: LEGS[k], group: (k + (side > 0 ? 1 : 0)) % 2, t: 1 };
      var h = footHome(leg, 0);
      leg.grip = grip(h.x, h.y, spider.a + side * leg.d.ang);
      var p = gripPos(leg.grip);
      leg.x = p.x; leg.y = p.y;
      spider.legs.push(leg);
    }
  }
  function footHome(leg, lead) {
    var a = spider.a + leg.side * leg.d.ang + spider.turn * lead;
    return {
      x: spider.x + Math.cos(a) * leg.d.reach * S + Math.cos(spider.a) * spider.v * lead,
      y: spider.y + Math.sin(a) * leg.d.reach * S + Math.sin(spider.a) * spider.v * lead
    };
  }

  function chooseTarget() {
    var best = null, bd = Infinity;
    flies.forEach(function (f) {
      if (f.wrap >= 1) return;
      var p = gripPos(f.grip), d = Math.hypot(p.x - spider.x, p.y - spider.y);
      if (d < bd) { bd = d; best = { x: p.x, y: p.y, fly: f, stop: S * 1.25, speed: 8.5 }; }
    });
    if (best) return best;
    if (time < pointer.until) return { x: pointer.x, y: pointer.y, stop: S * 0.9, speed: 6 };
    if (time > wander.next) {      // real spiders dash, freeze, then dash again
      wander.x = rand(W * 0.15, W * 0.85); wander.y = rand(H * 0.15, H * 0.8);
      wander.next = time + rand(2.5, 5.5);
    }
    return { x: wander.x, y: wander.y, stop: S * 0.6, speed: 4 };
  }

  function stepSpider(dt) {
    var sp = spider, t = chooseTarget();
    var dx = t.x - sp.x, dy = t.y - sp.y, dist = Math.hypot(dx, dy);
    var diff = dist > S * 0.4 ? angleDiff(Math.atan2(dy, dx), sp.a) : 0;
    var arrived = dist < t.stop;
    var wantTurn = arrived && !t.fly ? 0 : clamp(diff * 5, -4.2, 4.2);
    sp.turn += (wantTurn - sp.turn) * Math.min(1, dt * 10);
    sp.a += sp.turn * dt;
    var want = arrived ? 0 : Math.min(t.speed * S, (dist - t.stop) * 5 + S * 0.4) * Math.max(0, Math.cos(diff));
    sp.v += (want - sp.v) * Math.min(1, dt * 9);
    sp.x += Math.cos(sp.a) * sp.v * dt;
    sp.y += Math.sin(sp.a) * sp.v * dt;

    sp.wrapping = null;
    if (t.fly && dist < t.stop + S * 0.35 && Math.abs(diff) < 0.5) {
      sp.wrapping = t.fly;
      t.fly.wrap = Math.min(1, t.fly.wrap + dt / 1.8);
      if (t.fly.wrap >= 1) t.fly.doneAt = time;
    }

    var swinging = [0, 0], speed = Math.abs(sp.v) / S + Math.abs(sp.turn);
    sp.legs.forEach(function (l) { if (l.t < 1) swinging[l.group]++; });
    var late = [0, 0];
    sp.legs.forEach(function (l) {
      if (l.t < 1) return;
      var h = footHome(l, 0), p = gripPos(l.grip);
      l.err = Math.hypot(h.x - p.x, h.y - p.y) / S;
      late[l.group] = Math.max(late[l.group], l.err);
    });
    sp.legs.forEach(function (l) {
      if (l.t < 1) {
        l.t = Math.min(1, l.t + dt / clamp(0.2 - speed * 0.012, 0.085, 0.2));
        var e = l.t * l.t * (3 - 2 * l.t), q = gripPos(l.grip);
        l.x = l.fx + (q.x - l.fx) * e; l.y = l.fy + (q.y - l.fy) * e;
        if (l.t === 1) pluck(l.grip, (sp.x - q.x) * 0.35, (sp.y - q.y) * 0.35);
        return;
      }
      var pos = gripPos(l.grip);
      l.x = pos.x; l.y = pos.y;
      // Alternating groups of four: one group holds on while the other moves.
      var turnOk = swinging[1 - l.group] === 0 && late[l.group] >= late[1 - l.group];
      if ((turnOk && l.err > 0.62) || l.err > 1.7) {
        var to = footHome(l, 0.13);
        l.fx = l.x; l.fy = l.y; l.t = 0;
        l.grip = grip(to.x, to.y, sp.a + sp.turn * 0.13 + l.side * l.d.ang);
        swinging[l.group]++;
      }
    });
  }

  /* ---------- flies ---------- */
  function dropFly(x, y) {
    if (flies.length >= MAX_FLIES) flies.shift();
    var g = grip(x, y);
    pluck(g, rand(-1, 1) * S * 9, S * 14);
    flies.push({ grip: g, a: rand(0, TAU), wrap: 0, doneAt: 0, seed: rand(0, 100) });
    if (paused) draw();
  }
  function stepFlies(dt) {
    flies = flies.filter(function (f) { return f.wrap < 1 || time - f.doneAt < 6; });
    flies.forEach(function (f) {
      var life = 1 - f.wrap;
      if (life > 0 && Math.sin(time * 2.3 + f.seed) > 0.1) {
        pluck(f.grip, rand(-1, 1) * S * 260 * dt * life, rand(-1, 1) * S * 260 * dt * life);
        f.a += rand(-1, 1) * 9 * dt * life;
      }
    });
  }

  /* ---------- fur ----------
     Each body part is painted once, hair by hair, onto its own small canvas.
     Every frame then only has to place those pictures, which keeps it fast. */
  var LIGHT = -2.2; // the sun sits up and to the left
  var fur = {}, furKey = "", backdrop;

  function shade(c, k) { return "rgb(" + c.map(function (v) { return clamp(v * k, 0, 255) | 0; }).join(",") + ")"; }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  var DARK = [38, 27, 20], BROWN = [104, 74, 50], TAN = [178, 142, 101], PALE = [222, 196, 158];

  function sprite(x0, y0, x1, y1, px, paint) {
    var cv = document.createElement("canvas");
    cv.width = Math.ceil((x1 - x0) * px); cv.height = Math.ceil((y1 - y0) * px);
    var g = cv.getContext("2d");
    g.scale(px, px); g.translate(-x0, -y0); g.lineCap = "round";
    paint(g);
    return { cv: cv, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function hair(g, x, y, a, len, bend, w, color) {
    g.strokeStyle = color; g.lineWidth = w;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.55, y + Math.sin(a) * len * 0.55,
      x + Math.cos(a + bend) * len, y + Math.sin(a + bend) * len);
    g.stroke();
  }

  // One leg segment, pointing right. lit is -1 or 1: which side the sun is on.
  function legSprite(len, w0, w1, lit, px, bands) {
    var pad = 0.36;
    return sprite(-pad, -w0 - pad, len + pad, w0 + pad, px, function (g) {
      var i, x, v, w;
      function halfWidth(t) { return (w0 + (w1 - w0) * t) * (0.9 + 0.16 * Math.sin(Math.PI * clamp(t, 0, 1))); }
      function light(v) { return 0.4 + 0.85 * Math.max(0, Math.cos(Math.asin(clamp(v, -1, 1)) - lit * 0.65)); }
      // Long, fine bristles stand out from the sides.
      for (i = 0; i < len * 120; i++) {
        x = rand(0, len); v = Math.random() < 0.5 ? -1 : 1; w = halfWidth(x / len);
        hair(g, x, v * w * 0.7, v * rand(0.7, 1.35), rand(0.14, 0.3), -v * rand(0.1, 0.5), 0.011,
          shade(mix(BROWN, PALE, Math.random() * 0.7), v === lit ? 1.05 : 0.6));
      }
      g.fillStyle = shade(DARK, 0.75);
      g.beginPath(); g.arc(0, 0, w0 * 0.9, Math.PI / 2, -Math.PI / 2); g.arc(len, 0, w1 * 0.9, -Math.PI / 2, Math.PI / 2);
      g.closePath(); g.fill();
      // Then a dense coat lying towards the foot, laid from the foot upwards.
      var n = Math.round(len * (w0 + w1) * 3600);
      for (i = 0; i < n; i++) {
        var t = 1.04 - (i / n) * 1.1; v = rand(-1, 1); w = halfWidth(t);
        var ring = bands ? Math.pow(Math.abs(Math.cos(t * Math.PI)), 5) : 0.45;
        var c = mix(mix(BROWN, TAN, 0.55), DARK, clamp(ring * 0.95 + rand(-0.25, 0.25), 0, 1));
        if (Math.random() < 0.07) c = PALE;
        hair(g, t * len, v * w, v * 0.75 + rand(-0.25, 0.25), rand(0.07, 0.13), -v * 0.3, 0.014, shade(c, light(v) * rand(0.75, 1.2)));
      }
    });
  }

  function abdomenSprite(px) {
    var A = 1.12, B = 0.86;
    return sprite(-1.6, -1.3, 1.5, 1.3, px, function (g) {
      function wide(u) { return B * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.16 * u); }
      var i, u, v;
      [-1, 1].forEach(function (s) {  // spinnerets
        for (i = 0; i < 160; i++) hair(g, -A * 0.93, s * 0.09 + rand(-0.05, 0.05), Math.PI - s * 0.15 + rand(-0.2, 0.2), rand(0.12, 0.27), 0, 0.016, shade(BROWN, rand(0.5, 1.1)));
      });
      for (i = 0; i < 900; i++) {     // wispy outline
        var a = rand(0, TAU); u = Math.cos(a); v = Math.sin(a);
        var out = Math.atan2(v / B, u / A), back = Math.atan2(Math.sin(out) * 1, Math.cos(out) - 0.9);
        hair(g, u * A * 0.95, (v < 0 ? -1 : 1) * wide(u) * 0.95, back, rand(0.14, 0.32), rand(-0.3, 0.3), 0.012, shade(mix(BROWN, PALE, Math.random()), 0.85));
      }
      g.fillStyle = shade(DARK, 0.8); g.beginPath();
      for (i = 0; i <= 60; i++) { u = Math.cos(i / 60 * TAU); g.lineTo(u * A, (i < 30 ? 1 : -1) * wide(u)); }
      g.fill();
      var n = 9500;
      for (i = 0; i < n; i++) {
        u = -1 + (i / n) * 1.98; v = rand(-1, 1);
        var y = v * wide(u), r2 = u * u * 0.8 + v * v * 0.85, z = Math.sqrt(Math.max(0.04, 1 - r2)), m = Math.abs(y);
        // Markings: a dark heart shape in front, pale chevrons behind, mottled sides.
        var c = mix(BROWN, TAN, 0.35 + 0.25 * Math.sin(u * 13 + m * 9) * Math.sin(m * 15));
        if (u > 0.15 && m < 0.2 * (1.15 - u) + 0.05) c = mix(DARK, BROWN, 0.1);
        else if (u > 0.05 && m < 0.2 * (1.15 - u) + 0.13) c = PALE;
        else if (u <= 0.15 && m < 0.5 * (u + 1.15)) c = ((u * 4.6 + m * 3.2 + 9) % 1) < 0.36 ? mix(TAN, PALE, 0.6) : mix(DARK, BROWN, 0.35);
        c = mix(c, Math.random() < 0.5 ? DARK : TAN, rand(0, 0.35));
        hair(g, u * A, y, Math.PI - v * 0.75 * (1 - Math.abs(u) * 0.3) + rand(-0.22, 0.22), rand(0.09, 0.17), v * 0.2, 0.014, shade(c, (0.38 + 0.8 * z) * rand(0.75, 1.2)));
      }
    });
  }

  function carapaceSprite(px) {
    var A = 0.78, B = 0.62;
    return sprite(-1.1, -0.95, 1.15, 0.95, px, function (g) {
      function wide(u) { return B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.5) * (u > 0 ? 1 - 0.3 * u : 1); }
      var i, u, v;
      for (i = 0; i < 420; i++) {
        var a = rand(0, TAU); u = Math.cos(a); v = Math.sin(a) < 0 ? -1 : 1;
        hair(g, u * A * 0.95, v * wide(u) * 0.95, Math.atan2(v * wide(u), u * A) + rand(-0.3, 0.3), rand(0.07, 0.17), 0, 0.011, shade(mix(BROWN, PALE, Math.random()), 0.8));
      }
      g.fillStyle = shade(DARK, 0.8); g.beginPath();
      for (i = 0; i <= 60; i++) { u = Math.cos(i / 60 * TAU); g.lineTo(u * A, (i < 30 ? 1 : -1) * wide(u)); }
      g.fill();
      for (i = 0; i < 5200; i++) {
        u = rand(-1, 1); v = rand(-1, 1);
        var y = v * wide(u), x = u * A, m = Math.abs(y), z = Math.sqrt(Math.max(0.05, 1 - u * u * 0.75 - v * v * 0.8));
        var dir = Math.atan2(y, x + 0.12);
        var c = mix(DARK, BROWN, 0.45);
        if (m < 0.075 + 0.05 * u) c = PALE;                 // pale stripe down the middle
        else if (Math.abs(v) > 0.76) c = TAN;               // pale margins
        else if (Math.cos(dir * 8) > 0.72) c = mix(DARK, [0, 0, 0], 0.35); // grooves
        c = mix(c, Math.random() < 0.5 ? DARK : TAN, rand(0, 0.3));
        hair(g, x, y, (u > 0.35 ? v * 0.5 : dir) + rand(-0.3, 0.3), rand(0.05, 0.1), 0, 0.012, shade(c, (0.42 + 0.78 * z) * rand(0.75, 1.2)));
      }
      g.strokeStyle = "rgba(12,7,4,0.75)"; g.lineWidth = 0.028; // the groove in the middle of the back
      g.beginPath(); g.moveTo(-0.2, 0); g.lineTo(-0.07, 0); g.stroke();
    });
  }

  var SEG = [ // lengths and half-widths, body to foot
    [1.62, 0.2, 0.165, 1], [0.48, 0.165, 0.15, 0], [0.64, 0.15, 0.12, 1], [0.56, 0.112, 0.085, 1], [0.34, 0.085, 0.07, 0]
  ];
  function buildFur(dpr) {
    var key = S.toFixed(1) + "/" + dpr;
    if (key === furKey) return;
    furKey = key;
    var px = S * dpr;
    fur.legs = SEG.map(function (d) {
      return [-1, 1].map(function (lit) { return legSprite(d[0], d[1], d[2], lit, px, d[3]); });
    });
    fur.jaw = [-1, 1].map(function (lit) { return legSprite(0.34, 0.17, 0.12, lit, px, 0); });
    fur.abdomen = abdomenSprite(px);
    fur.carapace = carapaceSprite(px);
  }

  function buildBackdrop() {        // out-of-focus leaves and light
    backdrop = document.createElement("canvas");
    backdrop.width = Math.ceil(W / 2); backdrop.height = Math.ceil(H / 2);
    var g = backdrop.getContext("2d"); g.scale(0.5, 0.5);
    var base = g.createLinearGradient(0, 0, W * 0.6, H);
    base.addColorStop(0, "#8b9a6b"); base.addColorStop(0.5, "#55684a"); base.addColorStop(1, "#2c3b30");
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    var tones = ["150,168,104", "46,66,44", "104,128,76", "34,50,38", "188,190,128"];
    for (var i = 0; i < 46; i++) {
      var r = rand(0.08, 0.3) * Math.max(W, H), x = rand(0, W), y = rand(0, H), c = tones[i % 5];
      if (i % 5 === 4) { r *= 0.45; y *= 0.6; }
      var b = g.createRadialGradient(x, y, 0, x, y, r);
      b.addColorStop(0, "rgba(" + c + ",0.42)"); b.addColorStop(0.55, "rgba(" + c + ",0.26)"); b.addColorStop(1, "rgba(" + c + ",0)");
      g.fillStyle = b; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  /* ---------- drawing ---------- */
  function put(s) { ctx.drawImage(s.cv, s.x, s.y, s.w, s.h); }
  function putSegment(pair, len, x1, y1, x2, y2, girth) {
    var a = Math.atan2(y2 - y1, x2 - x1), d = Math.hypot(x2 - x1, y2 - y1);
    ctx.save();
    ctx.translate(x1, y1); ctx.rotate(a); ctx.scale(d / len, S * (girth || 1));
    put(pair[1]);
    ctx.globalAlpha *= (Math.cos(a - Math.PI / 2 - LIGHT) + 1) / 2;
    put(pair[0]);
    ctx.restore();
  }

  // Where every joint of a leg is, from hip to foot.
  function jointsOf(l) {
    var sp = spider, c = Math.cos(sp.a), s = Math.sin(sp.a);
    var hx = l.d.hip * S, hy = l.side * 0.42 * S;
    var x = sp.x + c * hx - s * hy, y = sp.y + s * hx + c * hy;
    var dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy) || 1;
    var A = 1.5 * S, B = 1.9 * S, dd = clamp(d, S * 0.5, (A + B) * 0.995);
    var along = (A * A - B * B + dd * dd) / (2 * dd) * d / dd;
    var bend = l.side * l.d.knee, out = Math.sqrt(Math.max(0, A * A - along * along)) * bend * 0.8;
    var lift = l.t < 1 ? Math.sin(l.t * Math.PI) * 0.2 * S : 0;
    var fx = l.x, fy = l.y - lift;
    var kx = x + dx / d * along - dy / d * out, ky = y + dy / d * along + dx / d * out - lift;
    var ex = fx - kx, ey = fy - ky, pts = [[x, y]];
    [0, 0.24, 0.56, 0.84, 1].forEach(function (t) {
      var b = 0.42 * t * (1 - t) * bend;
      pts.push([kx + ex * t - ey * b, ky + ey * t + ex * b]);
    });
    return pts;
  }
  function drawLeg(p) {
    for (var i = 4; i >= 0; i--) putSegment(fur.legs[i], SEG[i][0], p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
  }

  function drawFly(f) {
    var p = gripPos(f.grip), life = 1 - f.wrap;
    ctx.save();
    ctx.globalAlpha = f.wrap >= 1 ? clamp((6 - (time - f.doneAt)) / 1.5, 0, 1) : 1;
    ctx.translate(p.x, p.y); ctx.rotate(f.a); ctx.scale(S / 44, S / 44);
    ctx.strokeStyle = "#1a1c1a"; ctx.lineWidth = 1.1; ctx.beginPath();
    [-1, 1].forEach(function (s) {
      [[6, 9], [0, 11], [-6, 10]].forEach(function (q) { ctx.moveTo(1, 0); ctx.lineTo(q[0] * 0.7, s * 6.5); ctx.lineTo(q[0] * 1.5, s * q[1]); });
    });
    ctx.stroke();
    var g = ctx.createRadialGradient(-6, -2, 0, -5, 0, 10);
    g.addColorStop(0, "#8fb59a"); g.addColorStop(0.4, "#3b6655"); g.addColorStop(1, "#13211d");
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-6, 0, 8, 5.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#2b3331"; ctx.beginPath(); ctx.ellipse(3, 0, 5.4, 4.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#6e261a"; ctx.beginPath(); ctx.ellipse(9, -2.5, 2.5, 3, 0.4, 0, TAU); ctx.ellipse(9, 2.5, 2.5, 3, -0.4, 0, TAU); ctx.fill();
    var flap = Math.sin(time * 90 + f.seed) * 0.35 * life;
    ctx.fillStyle = "rgba(225,235,235,0.42)"; ctx.strokeStyle = "rgba(50,55,50,0.5)"; ctx.lineWidth = 0.5;
    [-1, 1].forEach(function (s) {
      ctx.save(); ctx.translate(3, s * 2); ctx.rotate(s * (2.72 + flap));
      ctx.beginPath(); ctx.ellipse(10, 0, 11, 4.4, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
    });
    if (f.wrap > 0) {
      ctx.beginPath(); ctx.ellipse(-1, 0, 16, 9, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = "rgba(226,226,216," + f.wrap * 0.88 + ")"; ctx.fillRect(-18, -10, 36, 20);
      ctx.strokeStyle = "rgba(130,132,120,0.7)"; ctx.lineWidth = 0.6;
      for (var i = 0; i < Math.floor(f.wrap * 26); i++) {
        var x = -17 + (i * 7.3) % 32, tilt = i % 2 ? 8 : -6;
        ctx.beginPath(); ctx.moveTo(x, -10); ctx.quadraticCurveTo(x + tilt, 0, x + tilt * 0.6, 10); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawShadow(legs) {
    var sp = spider, c = Math.cos(sp.a), s = Math.sin(sp.a);
    ctx.save();
    ctx.translate(S * 0.5, S * 0.7); ctx.strokeStyle = ctx.fillStyle = "rgba(14,22,14,0.055)";
    ctx.lineJoin = ctx.lineCap = "round";
    [0.8, 0.69, 0.58, 0.47, 0.36, 0.25, 0.14].forEach(function (w) {
      ctx.lineWidth = S * w; ctx.beginPath();
      legs.forEach(function (p) { p.forEach(function (q, i) { i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); });
      ctx.stroke();
      ctx.beginPath(); ctx.ellipse(sp.x - c * S * 1.5, sp.y - s * S * 1.5, S * (0.95 + w * 0.5), S * (0.7 + w * 0.5), sp.a, 0, TAU); ctx.fill();
    });
    ctx.restore();
  }

  function sunOn(cx, r) {           // soft sunlight that stays put while the spider turns
    var a = LIGHT - spider.a, x = cx + Math.cos(a) * r * 0.45, y = Math.sin(a) * r * 0.45;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.5);
    g.addColorStop(0, "rgba(255,240,205,0.5)"); g.addColorStop(0.5, "rgba(128,128,128,0.05)"); g.addColorStop(1, "rgba(0,0,0,0.65)");
    ctx.globalCompositeOperation = "soft-light"; ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, 0, r, r * 0.77, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }

  function drawHead() {
    var chew = spider.wrapping ? Math.sin(time * 16) * 0.05 : 0;
    // Pedipalps: the two short feelers beside the jaws, always testing the air.
    [-1, 1].forEach(function (s) {
      var w = Math.sin(time * (spider.wrapping ? 13 : 3.1) + s) * 0.1;
      var p = [[0.5, s * 0.3], [0.98, s * (0.52 + w * 0.4)], [1.32, s * (0.46 + w)], [1.55, s * (0.3 + w)]];
      [3, 2, 1].forEach(function (i) { segLocal(fur.legs[i + 1], SEG[i + 1][0], p[i - 1], p[i], i === 3 ? 1.25 : 0.85); });
    });
    ctx.fillStyle = "#120a07";     // fangs
    [-1, 1].forEach(function (s) {
      ctx.beginPath(); ctx.moveTo(0.98, s * 0.2); ctx.quadraticCurveTo(1.2, s * 0.2, 1.17, s * (0.04 + chew)); ctx.quadraticCurveTo(1.1, s * 0.12, 0.96, s * 0.1); ctx.fill();
      segLocal(fur.jaw, 0.34, [0.68, s * 0.15], [1.0, s * (0.15 + chew)], 1);
    });
  }
  function segLocal(pair, len, a, b, girth) { // same as putSegment, in body units
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(ang); ctx.scale(Math.hypot(b[0] - a[0], b[1] - a[1]) / len, girth);
    put(pair[1]); ctx.globalAlpha = (Math.cos(ang + spider.a - Math.PI / 2 - LIGHT) + 1) / 2; put(pair[0]);
    ctx.restore();
  }
  function drawEyes() {             // wolf spider pattern: two big, two behind, four small in front
    var lx = Math.cos(LIGHT - spider.a), ly = Math.sin(LIGHT - spider.a);
    [[0.6, 0.125, 0.074], [0.42, 0.21, 0.058], [0.72, 0.055, 0.036], [0.7, 0.15, 0.03]].forEach(function (e) {
      [-1, 1].forEach(function (s) {
        var x = e[0], y = s * e[1], r = e[2];
        ctx.fillStyle = "#5c4229"; ctx.beginPath(); ctx.arc(x, y, r * 1.22, 0, TAU); ctx.fill();
        ctx.fillStyle = "#0b0706"; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(120,150,130,0.45)"; ctx.beginPath(); ctx.arc(x - lx * r * 0.35, y - ly * r * 0.35, r * 0.5, 0, TAU); ctx.fill();
        ctx.fillStyle = "#fffdf2"; ctx.beginPath(); ctx.arc(x + lx * r * 0.42, y + ly * r * 0.42, r * 0.27, 0, TAU); ctx.fill();
      });
    });
  }

  function draw() {
    var sp = spider, i;
    ctx.drawImage(backdrop, 0, 0, W, H);
    var legs = sp.legs.map(jointsOf);
    drawShadow(legs);

    [false, true].forEach(function (spoke) {
      ctx.beginPath();
      for (i = 0; i < strands.length; i++) {
        if (strands[i].spoke !== spoke) continue;
        var a = nodes[strands[i].a], b = nodes[strands[i].b];
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = spoke ? "rgba(240,244,232,0.6)" : "rgba(240,244,232,0.42)";
      ctx.lineWidth = spoke ? 1.1 : 0.8; ctx.stroke();
    });
    ctx.fillStyle = "rgba(250,253,245,0.75)"; ctx.beginPath(); // dew
    nodes.forEach(function (n) { if (n.dew) { ctx.moveTo(n.x + n.dew, n.y); ctx.arc(n.x, n.y, n.dew, 0, TAU); } });
    ctx.fill();

    flies.forEach(drawFly);
    if (sp.wrapping) {            // silk running to the catch
      var p = gripPos(sp.wrapping.grip);
      ctx.strokeStyle = "rgba(245,247,238,0.85)"; ctx.lineWidth = 0.9;
      [0, 4].forEach(function (n) {
        ctx.beginPath(); ctx.moveTo(legs[n][5][0], legs[n][5][1]);
        ctx.lineTo(p.x + Math.sin(time * 22 + n) * S * 0.3, p.y + Math.cos(time * 22 + n) * S * 0.2); ctx.stroke();
      });
    }

    // Back legs first so the front ones overlap them.
    [3, 7, 2, 6, 1, 5, 0, 4].forEach(function (n) { drawLeg(legs[n]); });

    ctx.save();
    ctx.translate(sp.x, sp.y); ctx.rotate(sp.a); ctx.scale(S, S);
    drawHead();
    ctx.save();
    ctx.translate(-0.6, 0); ctx.rotate(-sp.turn * 0.045); // the abdomen trails through turns
    var breathe = 1 + Math.sin(time * 2.2) * 0.014;
    ctx.translate(-1.0, 0); ctx.scale(breathe, breathe);
    put(fur.abdomen); sunOn(0, 1.1);
    ctx.restore();
    put(fur.carapace); sunOn(0, 0.76);
    drawEyes();
    ctx.restore();
  }

  /* ---------- running ---------- */
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = clamp(Math.min(W, H) / 13, 27, 62);
    flies = []; pointer.until = -1; wander.next = 0;
    buildFur(dpr); buildBackdrop(); buildWeb(); makeSpider(); draw();
  }

  var last = 0, bank = 0;
  function frame(now) {
    if (!paused) {
      bank += Math.min(0.05, (now - last) / 1000 || 0);
      while (bank >= STEP) {
        time += STEP; bank -= STEP;
        stepWeb(STEP); stepFlies(STEP); stepSpider(STEP);
      }
      draw();
    }
    last = now;
    requestAnimationFrame(frame);
  }

  function follow(e) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.until = time + 2.5; }
  canvas.addEventListener("pointermove", follow);
  canvas.addEventListener("pointerdown", function (e) { dropFly(e.clientX, e.clientY); });
  flyBtn.addEventListener("click", function () { dropFly(rand(W * 0.12, W * 0.88), rand(H * 0.12, H * 0.78)); });
  function label() { pauseBtn.textContent = paused ? "Play" : "Pause"; }
  pauseBtn.addEventListener("click", function () { paused = !paused; label(); });
  window.addEventListener("resize", resize);

  label(); resize(); requestAnimationFrame(frame);
})();
