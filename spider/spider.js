/* Obsidian spider: every step is worked out live, nothing is pre-drawn.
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
    var cx = W * 0.5, cy = H * 0.46, spokes = 17, per = spokes * 2;
    var gap = S * 1.05, rings = Math.ceil(Math.hypot(W, H) * 0.56 / gap);
    nodes = [{ rx: cx, ry: cy, x: cx, y: cy, vx: 0, vy: 0, links: [] }];
    strands = [];
    var angles = [], i, r;
    for (i = 0; i < spokes; i++) angles.push((i + rand(-0.22, 0.22)) / spokes * TAU);
    function id(ring, k) { return 1 + (ring - 1) * per + (k + per) % per; }
    function link(a, b, spoke) {
      strands.push({ a: a, b: b, spoke: spoke });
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
  function grip(x, y) {
    var best = null, bd = Infinity;
    for (var i = 0; i < strands.length; i++) {
      var a = nodes[strands[i].a], b = nodes[strands[i].b];
      var dx = b.x - a.x, dy = b.y - a.y;
      var t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      var ex = a.x + dx * t - x, ey = a.y + dy * t - y, d = ex * ex + ey * ey;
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
    { ang: 0.5, reach: 3.1, hip: 0.4, knee: 1 },
    { ang: 1.1, reach: 2.75, hip: 0.18, knee: 0.4 },
    { ang: 1.75, reach: 2.7, hip: -0.04, knee: -0.4 },
    { ang: 2.4, reach: 3.2, hip: -0.24, knee: -1 }
  ];

  function makeSpider() {
    spider = { x: W * 0.5, y: H * 0.46, a: -Math.PI / 2 + 0.4, v: 0, turn: 0, legs: [], wrapping: null };
    for (var i = 0; i < 8; i++) {
      var side = i < 4 ? -1 : 1, k = i % 4;
      var leg = { side: side, d: LEGS[k], group: (k + (side > 0 ? 1 : 0)) % 2, t: 1 };
      var h = footHome(leg, 0);
      leg.grip = grip(h.x, h.y);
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
        l.grip = grip(to.x, to.y);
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

  /* ---------- drawing ---------- */
  var LIGHT = -2.2; // the lamp sits up and to the left

  // A chunk of volcanic glass: flat facets, each shaded by which way it faces.
  function gem(len, wid, sides, taper, ridge) {
    var pts = [], i;
    for (i = 0; i < sides; i++) {
      var a = (i + 0.5) / sides * TAU, c = Math.cos(a);
      pts.push([c * len, Math.sin(a) * wid * (1 + taper * c)]);
    }
    var inner = pts.map(function (p) { return [p[0] * 0.5 + ridge, p[1] * 0.46]; });
    function facet(poly, light) {
      light = clamp(light, 0, 1);
      ctx.beginPath();
      poly.forEach(function (p, k) { k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      ctx.closePath();
      var g = light * light;
      ctx.fillStyle = "rgb(" + (12 + g * 150 | 0) + "," + (9 + g * 128 | 0) + "," + (20 + g * 205 | 0) + ")";
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.7; ctx.stroke(); // hides seams
    }
    for (i = 0; i < sides; i++) {
      var j = (i + 1) % sides;
      var n = Math.atan2((pts[i][1] + pts[j][1]) / wid, (pts[i][0] + pts[j][0]) / len);
      var lit = Math.cos(n + spider.a - LIGHT);
      facet([pts[i], pts[j], inner[j], inner[i]], 0.24 + 0.62 * Math.max(0, lit) + (i % 2 ? 0.07 : 0));
      facet([inner[i], inner[j], [ridge, 0]], 0.3 + 0.3 * lit + (i % 3 === 0 ? 0.12 : 0));
    }
  }

  function kneeOf(l) {
    var sp = spider, c = Math.cos(sp.a), s = Math.sin(sp.a);
    var hx = l.d.hip * S, hy = l.side * 0.38 * S;
    var x = sp.x + c * hx - s * hy, y = sp.y + s * hx + c * hy;
    var dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy) || 1;
    var A = 1.62 * S, B = 2.0 * S, dd = clamp(d, S * 0.5, (A + B) * 0.995);
    var along = (A * A - B * B + dd * dd) / (2 * dd);
    var out = Math.sqrt(Math.max(0, A * A - along * along)) * l.side * l.d.knee * 0.8;
    var lift = l.t < 1 ? Math.sin(l.t * Math.PI) * 0.22 * S : 0;
    return {
      hx: x, hy: y, fx: l.x, fy: l.y - lift,
      kx: x + dx / d * along - dy / d * out, ky: y + dy / d * along + dx / d * out - lift
    };
  }
  function taper(x1, y1, w1, x2, y2, w2) {
    var a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.arc(x1, y1, w1, a + Math.PI / 2, a - Math.PI / 2);
    ctx.arc(x2, y2, w2, a - Math.PI / 2, a + Math.PI / 2);
    ctx.closePath(); ctx.fill();
  }
  function drawLeg(k) {
    ctx.fillStyle = "#2b2142";
    taper(k.hx, k.hy, S * 0.17, k.kx, k.ky, S * 0.12);
    taper(k.kx, k.ky, S * 0.12, k.fx, k.fy, S * 0.035);
    var o = S * 0.045;            // the lit edge
    ctx.fillStyle = "#8d78bd";
    taper(k.hx - o, k.hy - o, S * 0.025, k.kx - o, k.ky - o, S * 0.032);
    taper(k.kx - o, k.ky - o, S * 0.032, k.fx, k.fy, S * 0.01);
    ctx.fillStyle = "#c9b6f5";
    ctx.beginPath(); ctx.arc(k.kx - o, k.ky - o, S * 0.045, 0, TAU); ctx.fill();
  }

  function drawFly(f) {
    var p = gripPos(f.grip), life = 1 - f.wrap;
    ctx.save();
    ctx.globalAlpha = f.wrap >= 1 ? clamp((6 - (time - f.doneAt)) / 1.5, 0, 1) : 1;
    ctx.translate(p.x, p.y); ctx.rotate(f.a); ctx.scale(S / 40, S / 40);
    if (life > 0) {
      var flap = Math.sin(time * 90 + f.seed) * 0.35 * life;
      ctx.fillStyle = "rgba(200,225,235,0.5)";
      [-1, 1].forEach(function (s) {
        ctx.save(); ctx.rotate(s * (2.5 + flap));
        ctx.beginPath(); ctx.ellipse(12, 0, 13, 5, 0, 0, TAU); ctx.fill(); ctx.restore();
      });
      ctx.fillStyle = "#5f8f86"; ctx.beginPath(); ctx.ellipse(-3, 0, 9, 5.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#c4553d"; ctx.beginPath(); ctx.arc(7, -2.6, 3, 0, TAU); ctx.arc(7, 2.6, 3, 0, TAU); ctx.fill();
    }
    if (f.wrap > 0) {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, 15, 9, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = "rgba(226,220,240," + f.wrap * 0.9 + ")"; ctx.fillRect(-16, -10, 32, 20);
      ctx.strokeStyle = "#a79cc2"; ctx.lineWidth = 0.9;
      for (var i = 0; i < Math.floor(f.wrap * 14); i++) {
        var x = -15 + (i * 7) % 30, tilt = i % 2 ? 7 : -5;
        ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x + tilt, 10); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function draw() {
    var sp = spider, i;
    ctx.fillStyle = "#14111c"; ctx.fillRect(0, 0, W, H);

    [false, true].forEach(function (spoke) {
      ctx.beginPath();
      for (i = 0; i < strands.length; i++) {
        if (strands[i].spoke !== spoke) continue;
        var a = nodes[strands[i].a], b = nodes[strands[i].b];
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = spoke ? "#5b5075" : "#443b5a";
      ctx.lineWidth = spoke ? 1.3 : 1; ctx.stroke();
    });

    flies.forEach(drawFly);
    var knees = sp.legs.map(kneeOf);

    // Shadow, on a surface just behind the web.
    ctx.save();
    ctx.translate(S * 0.35, S * 0.5); ctx.globalAlpha = 0.33; ctx.strokeStyle = ctx.fillStyle = "#000";
    ctx.lineWidth = S * 0.13; ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath();
    knees.forEach(function (k) { ctx.moveTo(k.hx, k.hy); ctx.lineTo(k.kx, k.ky); ctx.lineTo(k.fx, k.fy); });
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(sp.x - Math.cos(sp.a) * S * 1.2, sp.y - Math.sin(sp.a) * S * 1.2, S * 1.05, S * 0.78, sp.a, 0, TAU);
    ctx.fill(); ctx.restore();

    if (sp.wrapping) {            // silk running to the catch
      var p = gripPos(sp.wrapping.grip);
      ctx.strokeStyle = "#e2dcf0"; ctx.lineWidth = 1;
      [0, 4].forEach(function (n) {
        ctx.beginPath(); ctx.moveTo(knees[n].fx, knees[n].fy);
        ctx.lineTo(p.x + Math.sin(time * 22 + n) * S * 0.3, p.y + Math.cos(time * 22 + n) * S * 0.2); ctx.stroke();
      });
    }

    knees.forEach(drawLeg);

    ctx.save();
    ctx.translate(sp.x, sp.y); ctx.rotate(sp.a);
    var breathe = 1 + Math.sin(time * 2.4) * 0.018;
    ctx.save(); ctx.translate(-S * 1.36, 0); ctx.scale(breathe, breathe);
    gem(S * 0.98, S * 0.7, 11, -0.16, -S * 0.12); ctx.restore();
    ctx.fillStyle = "#09070e";    // fangs
    [-1, 1].forEach(function (s) {
      var chew = sp.wrapping ? Math.sin(time * 18) * 0.07 : 0;
      taper(S * 0.55, s * S * 0.17, S * 0.12, S * 0.95, s * S * (0.13 + chew), S * 0.04);
    });
    gem(S * 0.66, S * 0.5, 9, 0.02, S * 0.08);
    ctx.fillStyle = "#c7a6ff";    // eight eyes
    [[0.5, 0.09, 0.062], [0.43, 0.23, 0.048], [0.35, 0.1, 0.036], [0.3, 0.27, 0.034]].forEach(function (e) {
      [-1, 1].forEach(function (s) {
        ctx.beginPath(); ctx.arc(e[0] * S, s * e[1] * S, e[2] * S, 0, TAU); ctx.fill();
      });
    });
    ctx.restore();
  }

  /* ---------- running ---------- */
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = clamp(Math.min(W, H) / 15, 24, 52);
    flies = []; pointer.until = -1; wander.next = 0;
    buildWeb(); makeSpider(); draw();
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
