// Draws any moment of the film. filmFrame(t) depends only on t, so frames can be made in any order.
(function () {
  const W = 1920, H = 1080, TAU = Math.PI * 2, HALF = Math.PI;
  const mix = (a, b, k) => a + (b - a) * k, clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const ALL = ["block", "piston", "rod", "crank", "flywheel", "head", "valve", "cam", "belt", "cover", "intake", "fuel", "plug", "exhaust", "water", "pan", "alternator"];
  const STEP = [["Suck", "#1674b8"], ["Squeeze", "#7644c4"], ["Bang", "#d5301c"], ["Blow", "#5d6270"]];
  // For each scene: f where the camera looks, d how far away, yaw/pitch its angle, clear how see-through
  // the casings are, show which parts are drawn (1 solid, smaller is ghostly), gas the coloured gas.
  const S = {
    intro: { f: [0, 2.35, 0], d: 21, yaw: -0.6, pitch: 0.28, clear: 0, all: 1, turn: 0.05 },
    block: { f: [0, 1.1, 0], d: 14, yaw: -0.5, pitch: 0.62, clear: 0, show: { block: 1 } },
    piston: { f: [0, 1.6, 0], d: 11.5, yaw: -0.35, pitch: 0.16, clear: 0.95, show: { piston: 1, block: 0.8, rod: 0.25 } },
    rod: { f: [0, 1.15, 0], d: 10.5, yaw: -0.4, pitch: 0.12, clear: 1, show: { rod: 1, piston: 0.4, crank: 0.4 } },
    crank: { f: [0, 0.8, 0], d: 12, yaw: -0.55, pitch: 0.2, clear: 1, show: { crank: 1, rod: 0.8, piston: 0.8 } },
    flywheel: { f: [1.6, 0.3, 0], d: 11, yaw: 0.85, pitch: 0.2, clear: 1, show: { flywheel: 1, crank: 1, rod: 0.3, piston: 0.3 } },
    head: { f: [0, 2.2, 0], d: 14, yaw: -0.5, pitch: 0.42, clear: 0, show: { head: 1, block: 0.3 } },
    valve: { f: [0.2, 3.1, 0], d: 8, yaw: -0.4, pitch: 0.14, clear: 1, show: { valve: 1, head: 1, cam: 0.12 } },
    cam: { f: [0, 3.4, 0], d: 9.5, yaw: -0.65, pitch: 0.3, clear: 1, show: { cam: 1, valve: 1 } },
    belt: { f: [-2, 1.95, 0], d: 14.6, yaw: -1.05, pitch: 0.12, clear: 1, show: { belt: 1, cam: 1, crank: 1 } },
    cover: { f: [0, 3.2, 0], d: 12.5, yaw: -0.55, pitch: 0.5, clear: 0, show: { cover: 1, head: 1, plug: 1 } },
    intake: { f: [0, 3.4, 1.2], d: 11, yaw: -0.5, pitch: 0.2, clear: 0, show: { intake: 1, head: 1 } },
    fuel: { f: [0.1, 3.3, 1], d: 8.5, yaw: -0.4, pitch: 0.2, clear: 0.3, show: { fuel: 1, head: 1 } },
    plug: { f: [-1.3, 3.1, 0], d: 7.5, yaw: -0.3, pitch: 0.1, clear: 1, show: { plug: 1, piston: 1, block: 1, head: 0.5 }, gas: 1 },
    steps: { f: [-1.55, 1.75, 0], d: 9, yaw: -0.12, pitch: 0.06, clear: 1, show: { piston: 1, rod: 1, crank: 1, block: 1, head: 1, valve: 1, cam: 1, plug: 1 }, gas: 1 },
    exhaust: { f: [0.3, 1.8, -1], d: 12.5, yaw: HALF + 0.45, pitch: 0.16, clear: 0, show: { exhaust: 1, head: 1, block: 0.5 } },
    water: { f: [-0.5, 1.5, 0], d: 12, yaw: HALF * 2 - 0.65, pitch: 0.18, clear: 1, show: { water: 1, block: 1, piston: 0.5 } },
    pan: { f: [0, 0.2, 0], d: 13.5, yaw: HALF * 2 - 0.5, pitch: 0.34, clear: 0.9, show: { pan: 1, crank: 0.6 } },
    alternator: { f: [-2.9, 0.9, -0.9], d: 9, yaw: HALF * 2 - 1.75 - 0.4, pitch: 0.18, clear: 0, show: { alternator: 1 } },
    end: { f: [0, 2.1, 0], d: 19.5, yaw: HALF * 2 - 0.55, pitch: 0.24, clear: 0.9, all: 1, gas: 1, turn: 0.04 }
  };
  let T, SC, film, g, gl, renderer, camera, scene, engine, dots, mats = [];

  window.filmReady = async (width, script, times) => {
    T = times; SC = script;
    film = document.getElementById("film"); film.width = width; film.height = width * H / W; g = film.getContext("2d");
    g.scale(width / W, width / W);
    await Promise.all(["400", "500", "600", "700"].map((w) => document.fonts.load(w + " 40px Fredoka")));
    gl = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: !window.NOAA, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(film.width, film.height, false); renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = !window.NOSHADOW; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 120);
    engine = EngineModel.build(THREE); await engine.ready; scene.add(engine.root);
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: "#4c4e52", side: THREE.BackSide })));
    for (const [x, y, z, w, h, d] of [[0, 9, 0, 12, 0.2, 5], [-9, 3, 4, 0.2, 8, 3], [5, 4, 9, 7, 3, 0.2], [-4, 5, -9, 6, 4, 0.2], [9, 1, -2, 0.2, 5, 4], [0, -9, 0, 14, 0.2, 14]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.94).multiplyScalar(y < -5 ? 0.35 : 7) }));
      m.position.set(x, y, z); room.add(m);
    }
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.04).texture;
    const sun = new THREE.DirectionalLight("#fff6e8", 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -9, near: 1, far: 40 });
    camera.add(sun); sun.position.set(-7, 10, 4); camera.add(sun.target); sun.target.position.set(0, 0, -12); scene.add(camera);
    // Everything can fade, so every material must allow it.
    for (const id of ALL) {
      const set = new Set(); engine.parts[id].traverse((o) => { if (o.material) set.add(o.material); });
      for (const m of set) { mats.push([id, m, m.transparent ? null : 1]); m.transparent = true; }
    }
    dots = engine.root.children.filter((o) => !ALL.includes(o.userData.part));
    // Crankshaft turns: steady, except that the four steps follow the words.
    let deg = 40;
    T.forEach((s, i) => {
      const len = s.to - s.from; s.deg = deg; s.rate = 120;
      if (T[i + 1] && T[i + 1].id === "steps") { const end = Math.round((deg + s.rate * len - 330) / 720) * 720 + 330; s.rate = (end - deg) / len; }
      if (s.id === "steps") s.rate = null;
      deg = s.rate ? deg + s.rate * len : deg + 30 + 720 + 720;
    });
    return T[T.length - 1].to;
  };
  function degAt(s, t) {
    if (s.rate) return s.deg + s.rate * (t - s.from);
    const L = s.lines; let d = s.deg + 30 * ease((t - s.from) / (L[0].to - s.from));
    for (let k = 1; k <= 4; k++) d += 180 * ease((t - L[k].from - 0.7) / (L[k].to - L[k].from - 0.5));
    return d + 720 * clamp((t - L[5].from) / (s.to - L[5].from));
  }
  const weight = (c, id) => (c.all ? 1 : c.show[id] || 0);

  window.filmFrame = (t) => {
    let i = T.findIndex((s) => t < s.to); if (i < 0) i = T.length - 1;
    const now = T[i], old = T[Math.max(0, i - 1)], c = S[now.id], p = S[old.id], info = SC[i], u = t - now.from;
    const k = i ? ease(u / 1.5) : 1, deg = degAt(now, t);
    const like = info.like ? now.lines[now.lines.length - 1] : null;
    const card = like ? ease((t - like.from + 0.35) / 0.5) * (1 - ease((t - now.to + 0.45) / 0.45)) : 0;

    // --- Camera and engine ---
    const turn = (q, s) => q.yaw + (q.turn || 0.018) * (Math.min(t, s.to) - s.from);
    const yaw = mix(turn(p, old), turn(c, now), k), pitch = mix(p.pitch, c.pitch, k), f = c.f.map((v, n) => mix(p.f[n], v, k));
    let apart = 0;
    if (now.id === "intro") apart = ease((t - now.lines[3].from + 0.2) / 2.6);
    if (now.id === "block") apart = 1 - ease(u / 1.3);
    if (now.id === "end") apart = 0;
    const wide = apart * (now.id === "intro" ? 1 : 1 - k), d = mix(p.d, c.d, k) + 10 * wide + 1.6 * Math.sin(k * Math.PI);
    f[1] += 2.5 * wide;
    camera.position.set(f[0] + Math.sin(yaw) * Math.cos(pitch) * d, f[1] + Math.sin(pitch) * d, f[2] + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(...f);
    camera.setViewOffset(W, H, 330 * card, 20, W, H); camera.updateMatrixWorld();
    engine.pose(((deg % 720) + 720) % 720, apart);
    engine.look(mix(p.clear, c.clear, k), info.part, "#1c2130", false);
    const flash = Math.max(0, 1 - Math.abs(u - 1.7) / 0.9) * 0.55;
    for (const [id, m, solid] of mats) {
      const w = mix(weight(p, id), weight(c, id), k);
      if (m.emissiveIntensity !== undefined && !m.isMeshBasicMaterial && id === info.part) m.emissiveIntensity = flash;
      if (solid) { m.opacity = w; m.depthWrite = w > 0.5; }
      else { if (m.userData.fixed === undefined) m.userData.fixed = m.userData.clearest || m.isLineBasicMaterial ? -1 : m.opacity; m.opacity = (m.userData.fixed < 0 ? m.opacity : m.userData.fixed) * w; }
    }
    for (const id of ALL) engine.parts[id].visible = mix(weight(p, id), weight(c, id), k) > 0.02;
    engine.root.traverse((o) => { if (o.isMesh) o.castShadow = o.material.opacity > 0.9; });
    if (mix(p.gas || 0, c.gas || 0, k) < 0.6) for (const o of dots) o.visible = false; else dots[dots.length - 1].visible = weight(c, "valve") > 0.5;
    // While the steps are explained one at a time, only cylinder 1 shows its gas.
    const solo = now.id === "steps" && t < now.lines[5].from, last = dots[dots.length - 1];
    if (solo) dots.slice(1, 4).forEach((o) => { o.visible = false; });
    last.count = solo ? 14 : 56;
    renderer.render(scene, camera);

    // --- Background, picture, then the words on top ---
    const bg = g.createRadialGradient(W / 2, H * 0.44, 200, W / 2, H * 0.44, 1150);
    bg.addColorStop(0, "#f6f5f1"); bg.addColorStop(1, "#bfc0bd"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.drawImage(gl, 0, 0, W, H);
    const text = (s, x, y, size, color, w = 600, align = "left") => { g.font = `${w} ${size}px Fredoka`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y); return g.measureText(s).width; };
    const slab = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };

    // Title
    const come = ease(u / 0.6) * (1 - ease((t - now.to + 0.35) / 0.35));
    g.globalAlpha = come;
    if (now.id === "intro" && t < now.lines[1].from) { g.globalAlpha = come * (1 - ease((t - now.lines[1].from + 0.5) / 0.4)); slab(0, 90, W, 210, 0, "#ffcf33"); text(info.title, W / 2, 200, 130, "#1c2130", 600, "center"); }
    else if (now.id === "end") { slab(0, 60, W, 150, 0, "#ffcf33"); text(info.title, W / 2, 138, 96, "#1c2130", 600, "center"); }
    else if (now.id !== "intro") {
      g.font = "600 84px Fredoka"; const w = g.measureText(info.title).width, x = -40 * (1 - ease(u / 0.6));
      slab(x - 30, 60, w + 150, 128, 28, "#ffcf33"); text(info.title, x + 70, 127, 84, "#1c2130");
      if (info.part) text(`Part ${ALL.filter((q) => SC.findIndex((z) => z.part === q) <= i).length} of 17`, x + 74, 226, 36, "#4d5364", 500);
    }
    g.globalAlpha = 1;

    // A pointer to the part
    if (info.part) {
      const a = ease((u - 1.3) / 0.4) * (1 - ease((t - (like ? like.from : now.to) + 0.6) / 0.3));
      if (a > 0) {
        const v = engine.parts[info.part].userData.anchor.getWorldPosition(new THREE.Vector3()).project(camera), x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H, tx = Math.min(W - 420, x + 300), ty = Math.max(150, y - 210);
        g.globalAlpha = a; g.strokeStyle = "#d5301c"; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y); g.lineTo(mix(x, tx, a), mix(y, ty, a)); g.stroke();
        g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fillStyle = "#d5301c"; g.fill();
        g.font = "600 44px Fredoka"; const w = g.measureText(info.title).width; slab(tx - 20, ty - 38, w + 60, 76, 38, "#d5301c"); text(info.title, tx + 10, ty + 3, 44, "#fff"); g.globalAlpha = 1;
      }
    }

    // The four steps
    if (now.id === "steps") {
      const watch = ease((u - 1.8) / 0.4) * (1 - ease((t - now.lines[5].from) / 0.4));
      if (watch > 0) {
        const v = new THREE.Vector3(EngineModel.CYL[0] - 0.55, 1.75, 0).project(camera), x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H;
        g.globalAlpha = watch; slab(x - 420, y - 40, 330, 80, 40, "#d5301c"); text("Watch this one", x - 255, y + 3, 42, "#fff", 600, "center");
        g.beginPath(); g.moveTo(x - 82, y - 26); g.lineTo(x - 30 + 8 * Math.sin(t * 5), y); g.lineTo(x - 82, y + 26); g.closePath(); g.fillStyle = "#d5301c"; g.fill(); g.globalAlpha = 1;
      }
      const L = now.lines, on = t > L[5].from ? EngineModel.step(((deg % 720) + 720) % 720, 0) : [1, 2, 3, 4].filter((n) => t >= L[n].from - 0.2).length - 1;
      STEP.forEach(([name, color], n) => {
        const y = 250 + n * 142, a = ease((t - L[0].to + 1.6 - n * 0.2) / 0.4), hot = n === on;
        g.globalAlpha = a; slab(1310 - (hot ? 24 : 0), y, 520 + (hot ? 48 : 0), 120, 26, hot ? color : "#fff");
        g.beginPath(); g.arc(1384, y + 60, 36, 0, TAU); g.fillStyle = hot ? "#fff" : color; g.fill();
        text(String(n + 1), 1384, y + 63, 46, hot ? color : "#fff", 600, "center"); text(name, 1450, y + 63, 64, hot ? "#fff" : "#1c2130"); g.globalAlpha = 1;
      });
    }

    // The everyday example
    if (card > 0) {
      const x = 1180 + (1 - card) * 760, y = 190;
      slab(x + 10, y + 14, 670, 640, 40, "rgba(28,33,48,.22)"); slab(x, y, 670, 640, 40, "#fff"); slab(x + 24, y + 24, 622, 470, 26, "#ffe59a");
      g.save(); g.beginPath(); g.roundRect(x + 24, y + 24, 622, 470, 26); g.clip(); g.translate(x + 335, y + 262); g.scale(1.08, 1.08); drawPicture(g, info.part, u); g.restore();
      let size = 48; do { g.font = `600 ${size}px Fredoka`; size -= 2; } while (g.measureText(info.tag).width > 610); text(info.tag, x + 335, y + 570, size + 2, "#1c2130", 600, "center");
    }

    // Captions
    const line = now.lines.find((l) => t >= l.from - 0.1 && t < l.to + 0.3);
    if (line) {
      g.font = "500 42px Fredoka"; const wrap = (max) => line.text.split(" ").reduce((r, w) => { const q = r[r.length - 1]; if (g.measureText(q + " " + w).width > max) r.push(w); else r[r.length - 1] = q ? q + " " + w : w; return r; }, [""]);
      // Narrow the box until the rows are about equally long.
      let max = 1240; const count = wrap(max).length; while (max > 300 && wrap(max - 20).length === count) max -= 20;
      const show = wrap(max), w = Math.max(...show.map((r) => g.measureText(r).width)), h = show.length * 54 + 34, y = H - 50 - h;
      slab(W / 2 - w / 2 - 36, y, w + 72, h, 24, "rgba(28,33,48,.9)");
      show.forEach((r, n) => text(r, W / 2, y + 46 + n * 54, 42, "#fff", 500, "center"));
    }
    // Progress
    g.fillStyle = "rgba(28,33,48,.15)"; g.fillRect(0, H - 12, W, 12); g.fillStyle = "#d5301c"; g.fillRect(0, H - 12, W * t / T[T.length - 1].to, 12);
    const end = T[T.length - 1].to, black = Math.max(1 - t / 0.5, (t - end + 0.8) / 0.8);
    if (black > 0) { g.globalAlpha = clamp(black); g.fillStyle = "#ffcf33"; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  };
})();
